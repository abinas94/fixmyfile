"use client";

import { useEffect, useRef, useState } from "react";
import { PenTool, Eraser, Upload, Type, Trash2, RotateCcw, RotateCw } from "lucide-react";
import Link from "next/link";
import { PDFDocument, degrees } from "pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import FileDropZone from "@/components/FileDropZone";
import ProcessingButton from "@/components/ProcessingButton";
import ToolContent from "@/components/ToolContent";
import { toolContentData } from "@/lib/tool-content-data";

type SignMode = "draw" | "upload" | "type";
// Placement as fractions of the displayed page: left, top, and width. Height follows the signature's shape.
type Placement = { fx: number; fy: number; fw: number };
type PageInfo = { index: number; dw: number; dh: number };
type Signature = { dataUrl: string; bytes: Uint8Array; aspect: number };
type SigOptions = { makeTransparent: boolean; threshold: number; rotation: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const normalizeAngle = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

// Strength 0-100 maps to a brightness cut-off. Higher strength removes more of the light background.
const strengthToThreshold = (strength: number) => 245 - strength * 0.9;

// Convert a point from the displayed page (top-left origin) to PDF user space (bottom-left origin),
// for a page that has a /Rotate of 0, 90, 180 or 270 degrees.
function displayToUser(rot: number, uw: number, uh: number, X: number, Y: number): [number, number] {
  switch (rot) {
    case 90: return [Y, X];
    case 180: return [uw - X, Y];
    case 270: return [uw - Y, uh - X];
    default: return [X, uh - Y];
  }
}

// Download without revoking the object URL immediately, which can abort the download in some browsers.
function triggerDownload(bytes: Uint8Array, name: string) {
  const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 60000);
}

// Turn any image into a PNG signature. Steps: downscale, rotate, optionally remove the light background,
// then trim empty margins so the signature places tightly.
async function preparePng(source: Blob, opts: SigOptions): Promise<Signature> {
  const bitmap = await createImageBitmap(source);
  // Signatures do not need more than about 1200 px, and smaller images process much faster.
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const sw = Math.max(1, Math.round(bitmap.width * scale));
  const sh = Math.max(1, Math.round(bitmap.height * scale));

  const rad = (opts.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rw = Math.max(1, Math.round(sw * cos + sh * sin));
  const rh = Math.max(1, Math.round(sw * sin + sh * cos));

  const rotated = document.createElement("canvas");
  rotated.width = rw;
  rotated.height = rh;
  const rctx = rotated.getContext("2d", { willReadFrequently: true })!;
  rctx.translate(rw / 2, rh / 2);
  rctx.rotate(rad);
  rctx.drawImage(bitmap, -sw / 2, -sh / 2, sw, sh);
  bitmap.close();

  const img = rctx.getImageData(0, 0, rw, rh);
  const d = img.data;
  const t = opts.threshold;
  let minX = rw, minY = rh, maxX = -1, maxY = -1;

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const i = (y * rw + x) * 4;
      if (opts.makeTransparent) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = (r + g + b) / 3;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        // Only neutral (paper-like) pixels are removed, so coloured ink such as blue pen survives.
        if (sat < 60) {
          const a = lum >= t ? 0 : lum <= t - 45 ? 255 : Math.round((255 * (t - lum)) / 45);
          d[i + 3] = Math.min(d[i + 3], a);
        }
      }
      if (d[i + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < 0) {
    throw new Error("No signature ink was found. Try a darker pen, a clearer photo, or a lower background removal strength.");
  }

  const pad = 4;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(rw - 1, maxX + pad);
  maxY = Math.min(rh - 1, maxY + pad);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;

  rctx.putImageData(img, 0, 0);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")!.drawImage(rotated, minX, minY, w, h, 0, 0, w, h);

  const blob = await new Promise<Blob>((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not prepare the signature image."))), "image/png")
  );
  return {
    dataUrl: out.toDataURL("image/png"),
    bytes: new Uint8Array(await blob.arrayBuffer()),
    aspect: h / w,
  };
}

// One rendered page with the signature overlay. The signature can be dragged and resized on the page.
function PageView({
  doc,
  info,
  width,
  selected,
  onSelect,
  placement,
  sig,
  onMove,
  onDropFile,
}: {
  doc: PDFDocumentProxy;
  info: PageInfo;
  width: number;
  selected: boolean;
  onSelect: () => void;
  placement: Placement | undefined;
  sig: Signature | null;
  onMove: (p: Placement) => void;
  onDropFile: (file: File, fx: number, fy: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const height = width * (info.dh / info.dw);
  const pageAspect = info.dh / info.dw;
  const sigAspect = sig ? sig.aspect : 1;
  const fhOf = (fw: number) => (fw * sigAspect) / pageAspect;
  const [drag, setDrag] = useState<{ mode: "move" | "resize"; sx: number; sy: number; start: Placement; rw: number; rh: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  const handleDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    const r = wrapRef.current?.getBoundingClientRect();
    if (!f || !r) return;
    onDropFile(f, clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
  };

  // Render the page at screen size times device pixel ratio, so text stays sharp like a scan.
  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    (async () => {
      try {
        const page = await doc.getPage(info.index + 1);
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = page.getViewport({ scale: (width / info.dw) * dpr });
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const rt = page.render({ canvasContext: ctx, viewport: vp, canvas } as unknown as Parameters<typeof page.render>[0]);
        task = rt;
        await rt.promise;
      } catch {
        // Cancelled on resize or page change, or the document was closed.
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, info.index, info.dw, info.dh, width]);

  const startDrag = (mode: "move" | "resize", e: React.PointerEvent<HTMLElement>) => {
    if (!placement || !wrapRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const r = wrapRef.current.getBoundingClientRect();
    setDrag({ mode, sx: e.clientX, sy: e.clientY, start: placement, rw: r.width, rh: r.height });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag;
    if (!d) return;
    const dx = (e.clientX - d.sx) / d.rw;
    const dy = (e.clientY - d.sy) / d.rh;
    if (d.mode === "move") {
      const fw = d.start.fw;
      onMove({
        fx: clamp(d.start.fx + dx, 0, 1 - fw),
        fy: clamp(d.start.fy + dy, 0, 1 - fhOf(fw)),
        fw,
      });
    } else {
      const fw = clamp(d.start.fw + dx, 0.05, Math.max(0.05, 1 - d.start.fx));
      onMove({
        fx: d.start.fx,
        fy: clamp(d.start.fy, 0, 1 - fhOf(fw)),
        fw,
      });
    }
  };

  const endDrag = () => {
    setDrag(null);
  };

  return (
    <div
      ref={wrapRef}
      onPointerDown={onSelect}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative mx-auto mb-6 bg-white shadow-md rounded ${dragOver ? "ring-4 ring-green-500" : selected ? "ring-2 ring-blue-500" : ""}`}
      style={{ width, height }}
    >
      <canvas ref={canvasRef} className="block" style={{ width, height }} />
      <span className="absolute top-2 left-2 text-[11px] px-1.5 py-0.5 rounded bg-black/60 text-white pointer-events-none">
        Page {info.index + 1}
      </span>
      {dragOver && (
        <div className="absolute inset-0 flex items-center justify-center bg-green-500/15 pointer-events-none">
          <span className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-sm font-medium">Drop signature here</span>
        </div>
      )}

      {placement && sig && (
        <div
          className="absolute border-2 border-dashed border-blue-500 bg-blue-500/5 cursor-move touch-none select-none"
          style={{
            left: `${placement.fx * 100}%`,
            top: `${placement.fy * 100}%`,
            width: `${placement.fw * 100}%`,
            height: `${fhOf(placement.fw) * 100}%`,
          }}
          onPointerDown={(e) => startDrag("move", e)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sig.dataUrl} alt="Your signature" className="w-full h-full object-contain pointer-events-none" draggable={false} />
          <div
            className="absolute -right-2 -bottom-2 w-4 h-4 bg-blue-600 rounded-sm cursor-nwse-resize touch-none"
            onPointerDown={(e) => startDrag("resize", e)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        </div>
      )}
    </div>
  );
}

// Parse a page list such as "1, 3, 5-7" into zero-based page indexes.
function parsePages(text: string, total: number): { ok: true; list: number[] } | { ok: false; error: string } {
  const parts = text.split(/[,\s]+/).filter(Boolean);
  if (!parts.length) return { ok: false, error: "Enter page numbers, for example 1, 3, 5-7." };
  const set = new Set<number>();
  for (const part of parts) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) return { ok: false, error: "\"" + part + "\" is not a valid page or range." };
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < a || b > total) return { ok: false, error: "\"" + part + "\" is outside pages 1 to " + total + "." };
    for (let i = a; i <= b; i++) set.add(i - 1);
  }
  return { ok: true, list: Array.from(set).sort((x, y) => x - y) };
}

const checkerboard = {
  backgroundImage:
    "linear-gradient(45deg,#e5e7eb 25%,transparent 25%),linear-gradient(-45deg,#e5e7eb 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e7eb 75%),linear-gradient(-45deg,transparent 75%,#e5e7eb 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0px",
};

export default function SignPDF() {
  const [files, setFiles] = useState<File[]>([]);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [current, setCurrent] = useState(0);
  const [placements, setPlacements] = useState<Record<number, Placement>>({});
  const [previewWidth, setPreviewWidth] = useState(600);
  const previewRef = useRef<HTMLDivElement>(null);

  // Signature source and options. The processed signature is recomputed whenever any of these change.
  const [signMode, setSignMode] = useState<SignMode>("upload");
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [sig, setSig] = useState<Signature | null>(null);
  const [bgRemove, setBgRemove] = useState(true);
  const [strength, setStrength] = useState(35);
  const [rotation, setRotation] = useState(0);
  const [typedName, setTypedName] = useState("");
  const [hasDrawn, setHasDrawn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  // Where a dropped file should be placed once its processed signature is ready.
  const pendingDrop = useRef<{ page: number; fx: number; fy: number } | null>(null);
  const pagesRef = useRef<PageInfo[]>([]);

  const [pageInput, setPageInput] = useState("");
  const [pageMsg, setPageMsg] = useState("");
  const [status, setStatus] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  // Keep the preview as wide as its container.
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setPreviewWidth(Math.min(900, Math.max(260, el.clientWidth)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [files.length]);

  // Keep a ref of page sizes for the async placement after a drop.
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  // Open the PDF for preview whenever a new file is chosen.
  const file = files[0];
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let loadTask: { promise: Promise<PDFDocumentProxy>; destroy: () => Promise<void> } | null = null;
    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        // Worker is served from our own site (copied from the installed pdfjs-dist), so it always matches the library version.
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const bytes = new Uint8Array(await file.arrayBuffer());
        const task = pdfjsLib.getDocument({ data: bytes });
        loadTask = task;
        const d = await task.promise;
        if (cancelled) {
          await task.destroy();
          return;
        }
        const infos: PageInfo[] = [];
        for (let i = 1; i <= d.numPages; i++) {
          const p = await d.getPage(i);
          const vp = p.getViewport({ scale: 1 });
          infos.push({ index: i - 1, dw: vp.width, dh: vp.height });
        }
        if (cancelled) return;
        setDoc(d);
        setPages(infos);
        setCurrent(0);
      } catch (e) {
        console.error(e);
        if (!cancelled) setStatus("This PDF could not be opened. It may be damaged or password-protected.");
      }
    })();
    return () => {
      cancelled = true;
      loadTask?.destroy().catch(() => {});
    };
  }, [file]);

  // Rebuild the signature whenever its source or any option changes.
  useEffect(() => {
    if (!sourceBlob) return;
    let cancelled = false;
    (async () => {
      try {
        const s = await preparePng(sourceBlob, {
          makeTransparent: bgRemove,
          threshold: strengthToThreshold(strength),
          rotation,
        });
        if (!cancelled) {
          setSig(s);
          setStatus("");
          // If the image was dropped on a page, centre the signature on the drop point.
          const drop = pendingDrop.current;
          if (drop) {
            pendingDrop.current = null;
            const info = pagesRef.current[drop.page];
            if (info) {
              const fw = 0.28;
              const fh = (fw * s.aspect) / (info.dh / info.dw);
              setPlacements((prev) => ({
                ...prev,
                [drop.page]: {
                  fx: clamp(drop.fx - fw / 2, 0, 1 - fw),
                  fy: clamp(drop.fy - fh / 2, 0, Math.max(0, 1 - fh)),
                  fw,
                },
              }));
            }
          }
        }
      } catch (e) {
        if (!cancelled) {
          pendingDrop.current = null;
          setSig(null);
          setStatus(e instanceof Error ? e.message : "Could not use this image.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceBlob, bgRemove, strength, rotation]);

  // Draw mode: canvas keeps a transparent background, so the signature has no white box.
  const pointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  };
  const onDrawStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawing.current = true;
    lastPt.current = pointFromEvent(e);
    setHasDrawn(true);
  };
  const onDrawMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d")!;
    const p = pointFromEvent(e);
    const last = lastPt.current ?? p;
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPt.current = p;
  };
  const onDrawEnd = () => {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    lastPt.current = null;
    canvasRef.current?.toBlob((b) => {
      if (b) setSourceBlob(b);
    }, "image/png");
  };
  const clearDrawing = () => {
    const c = canvasRef.current;
    if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setHasDrawn(false);
    setSourceBlob(null);
    setSig(null);
  };

  const onTypedChange = (value: string) => {
    setTypedName(value);
    if (!value.trim()) {
      setSourceBlob(null);
      setSig(null);
      return;
    }
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 220;
    const ctx = c.getContext("2d")!;
    ctx.font = "italic 96px Georgia, serif";
    ctx.fillStyle = "#111827";
    ctx.textBaseline = "middle";
    ctx.fillText(value, 24, 110);
    c.toBlob((b) => {
      if (b) setSourceBlob(b);
    }, "image/png");
  };

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setStatus("Please choose an image file (PNG, JPG or WebP).");
      return;
    }
    setSourceBlob(f);
  };

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    pickFile(e.target.files?.[0]);
    e.target.value = "";
  };

  const switchMode = (m: SignMode) => {
    setSignMode(m);
    setSourceBlob(null);
    setSig(null);
    setStatus("");
    setRotation(0);
  };

  const nudge = (delta: number) => setRotation((r) => normalizeAngle(r + delta));

  // A signature image dropped straight onto a PDF page: load it and place it at the drop point.
  const handleDropOnPage = (pageIndex: number, f: File, fx: number, fy: number) => {
    if (!f.type.startsWith("image/")) {
      setStatus("Please drop an image file (PNG, JPG or WebP), not a " + (f.type || "this type of file") + ".");
      return;
    }
    pendingDrop.current = { page: pageIndex, fx, fy };
    setSignMode("upload");
    setRotation(0);
    setCurrent(pageIndex);
    setSourceBlob(f);
  };

  const hasPlacement = (i: number) => placements[i] !== undefined;

  const addToPage = (i: number) => {
    setPlacements((prev) => ({ ...prev, [i]: { fx: 0.6, fy: 0.8, fw: 0.28 } }));
  };
  const removeFromPage = (i: number) => {
    setPlacements((prev) => {
      const next = { ...prev };
      delete next[i];
      return next;
    });
  };
  // Add the signature to the given pages. It uses the current page's position if it has one, else a default.
  // Pages that already have a signature keep their own position.
  const addToPages = (indices: number[]) => {
    const base = placements[current] ?? { fx: 0.6, fy: 0.8, fw: 0.28 };
    const fresh = indices.filter((i) => !placements[i]);
    if (fresh.length) {
      setPlacements((prev) => {
        const next = { ...prev };
        for (const i of fresh) if (!next[i]) next[i] = { ...base };
        return next;
      });
    }
    const kept = indices.length - fresh.length;
    setPageMsg(
      "Added to " + fresh.length + " page" + (fresh.length === 1 ? "" : "s") +
        (kept > 0 ? ". " + kept + " already had a signature and kept its position." : ".")
    );
  };

  const addToCustomPages = () => {
    const r = parsePages(pageInput, pages.length);
    if (!r.ok) {
      setPageMsg(r.error);
      return;
    }
    addToPages(r.list);
  };

  const addToAllPages = () => addToPages(pages.map((pg) => pg.index));

  const removeFromAllPages = () => {
    setPlacements({});
    setPageMsg("Removed from all pages.");
  };

  const setPlacementFor = (i: number) => (p: Placement) => {
    setPlacements((prev) => ({ ...prev, [i]: p }));
  };

  const handleSign = async () => {
    if (!files.length || !sig) return;
    const entries = Object.entries(placements);
    if (!entries.length) {
      alert("Place the signature on at least one page first.");
      return;
    }
    setIsProcessing(true);
    try {
      const pdf = await PDFDocument.load(new Uint8Array(await files[0].arrayBuffer()), { ignoreEncryption: true });
      const img = await pdf.embedPng(sig.bytes);
      const pdfPages = pdf.getPages();

      for (const [key, p] of entries) {
        const page = pdfPages[Number(key)];
        if (!page) continue;
        const uw = page.getWidth();
        const uh = page.getHeight();
        const rot = ((page.getRotation().angle % 360) + 360) % 360;
        // Size and position on the displayed page, which may be rotated relative to the stored page.
        const Wd = rot === 90 || rot === 270 ? uh : uw;
        const Hd = rot === 90 || rot === 270 ? uw : uh;
        const sw = p.fw * Wd;
        const sh = sw * sig.aspect;
        const X0 = p.fx * Wd;
        const Y0 = p.fy * Hd;
        // The bottom-left corner of the signature is the anchor. pdf-lib rotates the image about it.
        const [ax, ay] = displayToUser(rot, uw, uh, X0, Y0 + sh);
        page.drawImage(img, { x: ax, y: ay, width: sw, height: sh, rotate: degrees(rot) });
      }

      const out = await pdf.save();
      triggerDownload(out, `signed-${files[0].name}`);
      setIsComplete(true);
    } catch (error) {
      console.error(error);
      alert("Could not sign this PDF. " + (error instanceof Error ? error.message : ""));
    } finally {
      setIsProcessing(false);
    }
  };

  const isReady = !!sig && Object.keys(placements).length > 0;
  const signedPages = Object.keys(placements).map((k) => Number(k) + 1).sort((a, b) => a - b);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-8">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] mb-4">
          Back to tools
        </Link>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
            <PenTool className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">Sign PDF</h1>
            <p className="text-[var(--muted-foreground)]">Upload your signature, then drag it wherever you want on any page</p>
          </div>
        </div>
      </div>

      <FileDropZone
        onFilesSelected={(f) => {
          setFiles([f[0]]);
          setDoc(null);
          setPages([]);
          setPlacements({});
          setIsComplete(false);
          setStatus("");
        }}
        accept=".pdf"
        multiple={false}
        maxFiles={1}
        files={files}
        onRemoveFile={() => {
          setFiles([]);
          setDoc(null);
          setPages([]);
          setPlacements({});
        }}
      />

      {files.length > 0 && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Signature controls */}
          <div className="lg:col-span-1 p-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] space-y-5 h-fit">
            <div>
              <label className="block text-sm font-medium mb-2">1. Add your signature</label>
              <div className="flex gap-2 flex-wrap">
                {([
                  { id: "upload", label: "Upload", icon: Upload },
                  { id: "draw", label: "Draw", icon: PenTool },
                  { id: "type", label: "Type", icon: Type },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => switchMode(m.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium ${signMode === m.id ? "bg-[var(--primary)] text-white" : "bg-[var(--muted)] text-[var(--muted-foreground)]"}`}
                  >
                    <m.icon className="w-4 h-4" /> {m.label}
                  </button>
                ))}
              </div>
            </div>

            {signMode === "upload" && (
              <div className="space-y-2">
                <input ref={uploadRef} type="file" accept="image/*" onChange={onUpload} className="hidden" />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => uploadRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") uploadRef.current?.click();
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    pickFile(e.dataTransfer.files[0]);
                  }}
                  className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-[var(--primary)] bg-[var(--background)] hover:bg-[var(--accent)] cursor-pointer text-center transition-colors"
                >
                  <Upload className="w-8 h-8 text-[var(--primary)]" />
                  <span className="text-sm font-semibold">
                    {sourceBlob ? "Choose a different image" : "Click to upload your signature"}
                  </span>
                  <span className="text-xs text-[var(--muted-foreground)]">or drag and drop a PNG, JPG or WebP here, or straight onto a PDF page</span>
                </div>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Tip: a photo of your signature on plain paper works well. Background removal cleans it up.
                </p>
              </div>
            )}

            {signMode === "draw" && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-[var(--muted-foreground)]">Draw with mouse, finger or pen</span>
                  <button onClick={clearDrawing} className="flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-red-500">
                    <Eraser className="w-3 h-3" /> Clear
                  </button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={600}
                  height={200}
                  onPointerDown={onDrawStart}
                  onPointerMove={onDrawMove}
                  onPointerUp={onDrawEnd}
                  onPointerCancel={onDrawEnd}
                  onPointerLeave={onDrawEnd}
                  className="w-full bg-white border-2 border-dashed border-[var(--border)] rounded-xl cursor-crosshair touch-none"
                  style={{ height: "120px" }}
                />
                {!hasDrawn && <p className="text-xs text-[var(--muted-foreground)]">Draw your signature above.</p>}
              </div>
            )}

            {signMode === "type" && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={typedName}
                  onChange={(e) => onTypedChange(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-sm"
                />
                <p className="text-xs text-[var(--muted-foreground)]">Typed names use a script font. Drawing or uploading is more convincing for formal documents.</p>
              </div>
            )}

            {/* Options shared by every signature method */}
            {sourceBlob && (
              <div className="space-y-4 p-3 rounded-xl bg-[var(--muted)]">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={bgRemove} onChange={(e) => setBgRemove(e.target.checked)} className="rounded" />
                  Remove background
                </label>
                {bgRemove && (
                  <div>
                    <div className="flex justify-between text-xs">
                      <span>Removal strength</span>
                      <span>{strength}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={strength}
                      onChange={(e) => setStrength(Number(e.target.value))}
                      className="w-full accent-[var(--primary)]"
                    />
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      Raise it if grey paper shading remains. Lower it if light ink starts to disappear.
                    </p>
                  </div>
                )}
                <div>
                  <div className="text-sm font-medium mb-2">Rotate</div>
                  <div className="flex gap-2">
                    <button onClick={() => nudge(-90)} className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-xs bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)]">
                      <RotateCcw className="w-3.5 h-3.5" /> Left 90°
                    </button>
                    <button onClick={() => nudge(90)} className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-xs bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)]">
                      <RotateCw className="w-3.5 h-3.5" /> Right 90°
                    </button>
                    <button onClick={() => setRotation(0)} className="px-3 py-2 rounded-lg text-xs bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)]">
                      Reset
                    </button>
                  </div>
                  <div className="flex justify-between text-xs mt-3">
                    <span>Fine rotation</span>
                    <span>{rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={rotation}
                    onChange={(e) => setRotation(Number(e.target.value))}
                    className="w-full accent-[var(--primary)]"
                  />
                </div>
              </div>
            )}

            {status && <p className="text-xs text-amber-600">{status}</p>}
            {sig && (
              <div className="p-3 rounded-xl border border-[var(--border)]" style={checkerboard}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sig.dataUrl} alt="Signature preview" className="max-h-20 object-contain mx-auto" />
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-sm font-medium">2. Place it on the page</label>
              {pages.length > 0 && (
                <>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Page {current + 1} of {pages.length}. Click a page to select it, then drag the signature to any position. Drag the blue corner to resize.
                  </p>
                  {hasPlacement(current) ? (
                    <button onClick={() => removeFromPage(current)} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm bg-[var(--muted)] hover:text-red-500">
                      <Trash2 className="w-4 h-4" /> Remove from page {current + 1}
                    </button>
                  ) : (
                    <button
                      onClick={() => addToPage(current)}
                      disabled={!sig}
                      className="w-full px-3 py-2 rounded-xl text-sm font-medium bg-[var(--primary)] text-white disabled:opacity-40"
                    >
                      Add signature to page {current + 1}
                    </button>
                  )}
                  <div className="space-y-2 pt-1">
                    <label className="block text-xs font-medium">Add to custom pages</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={pageInput}
                        onChange={(e) => { setPageInput(e.target.value); setPageMsg(""); }}
                        onKeyDown={(e) => { if (e.key === "Enter" && sig) addToCustomPages(); }}
                        placeholder="e.g. 1, 3, 5-7"
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs"
                      />
                      <button
                        onClick={addToCustomPages}
                        disabled={!sig || !pageInput.trim()}
                        className="px-3 py-2 rounded-lg text-xs font-medium bg-[var(--primary)] text-white disabled:opacity-40"
                      >
                        Add
                      </button>
                    </div>
                    <button
                      onClick={addToAllPages}
                      disabled={!sig}
                      className="w-full px-3 py-2 rounded-xl text-xs font-medium bg-[var(--muted)] hover:border-[var(--primary)] border border-transparent disabled:opacity-40"
                    >
                      Add signature to all {pages.length} pages
                    </button>
                    {pageMsg && <p className="text-[11px] text-[var(--muted-foreground)]">{pageMsg}</p>}
                  </div>
                  {signedPages.length > 0 && (
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Signed on page{signedPages.length > 1 ? "s" : ""}: {signedPages.join(", ")}{" "}
                      <button onClick={removeFromAllPages} className="underline hover:text-red-500">Remove from all</button>
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="flex justify-center pt-2">
              <ProcessingButton
                onClick={handleSign}
                isProcessing={isProcessing}
                isComplete={isComplete}
                label="Sign & Download"
                disabled={!isReady}
              />
            </div>
          </div>

          {/* Whole-document preview */}
          <div className="lg:col-span-2">
            <div ref={previewRef} className="w-full max-h-[80vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--muted)] p-4">
              {!doc && !status && <p className="text-center text-sm text-[var(--muted-foreground)] py-10">Loading your PDF…</p>}
              {doc &&
                pages.map((info) => (
                  <PageView
                    key={info.index}
                    doc={doc}
                    info={info}
                    width={previewWidth}
                    selected={current === info.index}
                    onSelect={() => setCurrent(info.index)}
                    placement={placements[info.index]}
                    sig={sig}
                    onMove={setPlacementFor(info.index)}
                    onDropFile={(f, fx, fy) => handleDropOnPage(info.index, f, fx, fy)}
                  />
                ))}
            </div>
          </div>
        </div>
      )}

      <ToolContent {...toolContentData.signPdf} />
    </div>
  );
}
