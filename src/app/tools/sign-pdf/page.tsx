"use client";

import { useEffect, useRef, useState } from "react";
import { PenTool, Eraser, Upload, Type, Trash2 } from "lucide-react";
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

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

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

// Turn any image (PNG, JPG, WebP, etc.) into a PNG. Optionally makes white paper transparent
// and trims empty margins, so the signature can be placed without a white box around it.
async function preparePng(source: Blob, makeTransparent: boolean): Promise<Signature> {
  const bitmap = await createImageBitmap(source);
  const full = document.createElement("canvas");
  full.width = bitmap.width;
  full.height = bitmap.height;
  const fctx = full.getContext("2d", { willReadFrequently: true })!;
  fctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const img = fctx.getImageData(0, 0, full.width, full.height);
  const d = img.data;
  let minX = full.width, minY = full.height, maxX = -1, maxY = -1;

  for (let y = 0; y < full.height; y++) {
    for (let x = 0; x < full.width; x++) {
      const i = (y * full.width + x) * 4;
      if (makeTransparent) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = (r + g + b) / 3;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (sat < 60) {
          const a = lum >= 215 ? 0 : lum <= 170 ? 255 : Math.round((255 * (215 - lum)) / 45);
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
    throw new Error("No signature ink was found in this image. Try a clearer photo, or a darker pen.");
  }

  const pad = 4;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(full.width - 1, maxX + pad);
  maxY = Math.min(full.height - 1, maxY + pad);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;

  fctx.putImageData(img, 0, 0);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")!.drawImage(full, minX, minY, w, h, 0, 0, w, h);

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
}: {
  doc: PDFDocumentProxy;
  info: PageInfo;
  width: number;
  selected: boolean;
  onSelect: () => void;
  placement: Placement | undefined;
  sig: Signature | null;
  onMove: (p: Placement) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const height = width * (info.dh / info.dw);
  const pageAspect = info.dh / info.dw;
  const sigAspect = sig ? sig.aspect : 1;
  const fhOf = (fw: number) => (fw * sigAspect) / pageAspect;
  const [drag, setDrag] = useState<{ mode: "move" | "resize"; sx: number; sy: number; start: Placement; rw: number; rh: number } | null>(null);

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
      className={`relative mx-auto mb-6 bg-white shadow-md rounded ${selected ? "ring-2 ring-blue-500" : ""}`}
      style={{ width, height }}
    >
      <canvas ref={canvasRef} className="block" style={{ width, height }} />
      <span className="absolute top-2 left-2 text-[11px] px-1.5 py-0.5 rounded bg-black/60 text-white pointer-events-none">
        Page {info.index + 1}
      </span>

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

export default function SignPDF() {
  const [files, setFiles] = useState<File[]>([]);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [current, setCurrent] = useState(0);
  const [placements, setPlacements] = useState<Record<number, Placement>>({});
  const [previewWidth, setPreviewWidth] = useState(600);
  const previewRef = useRef<HTMLDivElement>(null);

  const [signMode, setSignMode] = useState<SignMode>("upload");
  const [sig, setSig] = useState<Signature | null>(null);
  const [makeTransparent, setMakeTransparent] = useState(true);
  const rawUpload = useRef<Blob | null>(null);
  const [typedName, setTypedName] = useState("");
  const [hasDrawn, setHasDrawn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);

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

  const applySource = async (blob: Blob, transparent: boolean) => {
    try {
      setStatus("Preparing signature…");
      const s = await preparePng(blob, transparent);
      setSig(s);
      setStatus("");
    } catch (e) {
      setSig(null);
      setStatus(e instanceof Error ? e.message : "Could not use this image.");
    }
  };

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
      if (b) applySource(b, false);
    }, "image/png");
  };
  const clearDrawing = () => {
    const c = canvasRef.current;
    if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setHasDrawn(false);
    setSig(null);
  };

  const onTypedChange = (value: string) => {
    setTypedName(value);
    if (!value.trim()) {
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
      if (b) applySource(b, false);
    }, "image/png");
  };

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    rawUpload.current = f;
    applySource(f, makeTransparent);
  };

  const toggleTransparent = (on: boolean) => {
    setMakeTransparent(on);
    if (signMode === "upload" && rawUpload.current) applySource(rawUpload.current, on);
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
  const copyToAllPages = () => {
    const base = placements[current] ?? { fx: 0.6, fy: 0.8, fw: 0.28 };
    const all: Record<number, Placement> = {};
    pages.forEach((p) => (all[p.index] = { ...base }));
    setPlacements(all);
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
                    onClick={() => {
                      setSignMode(m.id);
                      setSig(null);
                    }}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium ${signMode === m.id ? "bg-[var(--primary)] text-white" : "bg-[var(--muted)] text-[var(--muted-foreground)]"}`}
                  >
                    <m.icon className="w-4 h-4" /> {m.label}
                  </button>
                ))}
              </div>
            </div>

            {signMode === "upload" && (
              <div className="space-y-3">
                <input type="file" accept="image/*" onChange={onUpload} className="block w-full text-xs" />
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" checked={makeTransparent} onChange={(e) => toggleTransparent(e.target.checked)} className="mt-0.5" />
                  <span>Remove white paper background (recommended for a photo of a signature on paper)</span>
                </label>
                <p className="text-xs text-[var(--muted-foreground)]">PNG, JPG, WebP and most other image formats work.</p>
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
                <p className="text-xs text-[var(--muted-foreground)]">Typed names are shown in a script font. Drawing or uploading is more convincing for formal documents.</p>
              </div>
            )}

            {status && <p className="text-xs text-amber-600">{status}</p>}
            {sig && (
              <div className="p-3 rounded-xl border border-[var(--border)] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sig.dataUrl} alt="Signature preview" className="max-h-16 object-contain mx-auto" />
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
                  <button
                    onClick={copyToAllPages}
                    disabled={!sig || !hasPlacement(current) && Object.keys(placements).length === 0}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--muted)] disabled:opacity-40"
                  >
                    Same position on all pages
                  </button>
                  {signedPages.length > 0 && (
                    <p className="text-xs text-[var(--muted-foreground)]">Signed on page{signedPages.length > 1 ? "s" : ""}: {signedPages.join(", ")}</p>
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
