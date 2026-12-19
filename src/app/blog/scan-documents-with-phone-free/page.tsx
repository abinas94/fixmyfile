import Link from "next/link";
import GuideArticle from "@/components/GuideArticle";

const title = "How to Scan Documents with Your Phone for Free (Clean, Flat, Under 1 MB)";
const description =
  "A practical method to scan certificates, bills and forms with a phone camera: lighting, framing, flattening the page, turning photos into one PDF, and keeping the file small enough for uploads.";

export const metadata = {
  title: `${title} (2026) | FixMyFile`,
  description,
  alternates: { canonical: "/blog/scan-documents-with-phone-free" },
};

export default function Post() {
  return (
    <GuideArticle
      slug="scan-documents-with-phone-free"
      title={title}
      description={description}
      published="October 21, 2026"
      isoDate="2026-10-21"
      readTime="7 min read"
      related={[
        { href: "/tools/scan-to-pdf", label: "Scan to PDF" },
        { href: "/tools/image-to-pdf", label: "Image to PDF" },
        { href: "/tools/compress", label: "Compress PDF" },
        { href: "/tools/rotate", label: "Rotate PDF" },
        { href: "/tools/merge", label: "Merge PDF" },
      ]}
    >
      <p className="text-lg text-[var(--muted-foreground)]">
        You do not need a scanner to produce a document that looks like a scan. A phone camera, a plain table and a few
        minutes are enough for most certificates, bills, forms and ID copies. The difference between a usable scan and a
        blurry, tilted one is mostly lighting and framing, so those come first in this guide.
      </p>

      <h2>What you need</h2>
      <ul>
        <li>Your phone with a working camera and enough free storage for a few photos.</li>
        <li>A flat, plain surface, such as a table with a single-colour cover.</li>
        <li>Natural daylight, ideally from a window, with no direct sun on the page.</li>
        <li>The original document, not a photocopy of a photocopy.</li>
      </ul>

      <h2>Step 1: set up the light</h2>
      <p>
        Shadows are the main enemy. Place the page near a window so light falls on it from the side, not from above, and
        stand so that your own body and the phone do not cast a shadow across the paper. Turn off overhead lights if they
        create a glare or a yellow cast. A grey shadow in the corner of a scan usually means the light source was too
        close to one side of the page.
      </p>

      <h2>Step 2: frame the page straight on</h2>
      <p>
        Hold the phone directly above the document, with the lens parallel to the paper. Tilting the camera makes the
        page look trapezoid-shaped and makes text harder to read. Fill the frame with the page, leaving a small margin
        all round. If the document is A4, a little extra margin is fine, because you can crop it later. Tap the screen on
        the text to set focus, then take the picture.
      </p>

      <h2>Step 3: take several photos</h2>
      <p>
        Take one photo per page and check each one as you go. Look at the smallest text on the page. If you can read it
        at full size, the photo is sharp enough. If a page is slightly out of focus, retake it before you move on.
        Retaking one page now is far quicker than finding the mistake after you have combined everything.
      </p>

      <h2>Step 4: turn the photos into one PDF</h2>
      <ol>
        <li>
          Open <Link href="/tools/scan-to-pdf">Scan to PDF</Link> or <Link href="/tools/image-to-pdf">Image to PDF</Link>.
        </li>
        <li>Add your photos in page order.</li>
        <li>Choose a page fit that keeps the whole document visible, usually A4 for printed pages.</li>
        <li>Create the PDF and download it.</li>
      </ol>
      <p>
        Both tools work in your browser, so the photos are not uploaded to a server while they are converted. That is
        useful when the document contains personal details.
      </p>

      <h2>Step 5: fix rotation and order</h2>
      <p>
        If a page is sideways, rotate it with the <Link href="/tools/rotate">Rotate PDF</Link> tool and save again. If
        the pages are in the wrong order, rebuild the PDF from the photos in the correct sequence rather than trying to
        reorder a finished file. Rebuilding takes less time than repairing a mistake.
      </p>

      <h2>Step 6: keep the file small</h2>
      <p>
        A phone photo of one page can be several megabytes, so a ten-page scan can easily exceed the upload limit of a
        form. Compress the finished PDF with <Link href="/tools/compress">Compress PDF</Link>, starting with the balanced
        level. Check that the text is still sharp. If the document is still too large, lower the level one step, or
        split the file and upload only the pages you need.
      </p>
      <p>
        For a more detailed approach to file size limits, read our guide to{" "}
        <Link href="/blog/compress-pdf-for-form-upload">compressing a PDF for form upload</Link>.
      </p>

      <h2>Common problems and quick fixes</h2>
      <ul>
        <li>
          <strong>The page has a grey gradient.</strong> The light was uneven. Move the page closer to the window and
          retake it, or use the phone&apos;s document or scan mode if it has one.
        </li>
        <li>
          <strong>The text looks wavy.</strong> The paper was curled. Press it flat with a book or a clean ruler on the
          edges, and avoid pressing on the middle of the text.
        </li>
        <li>
          <strong>The edges are cut off.</strong> The frame was too tight. Retake with more room around the page.
        </li>
        <li>
          <strong>The file is huge.</strong> Lower the photo resolution in your camera settings for future scans, or
          compress the PDF afterwards.
        </li>
        <li>
          <strong>Colour is wrong.</strong> Photos of printed pages under coloured light can look tinted. Use daylight, or
          switch the output to greyscale for text-only documents.
        </li>
      </ul>

      <h2>Checklist before you upload</h2>
      <ul>
        <li>Every page is in the right order and the right way up.</li>
        <li>The smallest text can be read at full size.</li>
        <li>No page is cut off at the edges.</li>
        <li>The file size is under the limit the form gives.</li>
        <li>The file name is short and uses letters and numbers only.</li>
      </ul>

      <h2>When a phone scan is not enough</h2>
      <p>
        Some institutions ask for a certified or attested copy, which means a photocopy or original is needed with a stamp
        or signature from the issuing office. A phone scan does not replace that. If the form asks for a certified copy,
        follow the form&apos;s instructions rather than assuming a scan is acceptable.
      </p>

      <h2>Privacy</h2>
      <p>
        Scans often contain identity numbers, addresses and bank details. Keep the original paper in a safe place, and
        choose tools that process files on your device when you can. Delete the temporary photos from your gallery after
        the PDF is saved, if you do not need them.
      </p>
    </GuideArticle>
  );
}
