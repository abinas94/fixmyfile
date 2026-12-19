"use client";

import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";

const posts = [
  {
    slug: "scan-documents-with-phone-free",
    title: "How to Scan Documents with Your Phone for Free (Clean, Flat, Under 1 MB)",
    description: "Lighting, framing and flattening tips, then turn phone photos into one small PDF for uploads and email.",
    date: "October 21, 2026",
    readTime: "7 min read",
  },
  {
    slug: "pdf-to-word-for-resume",
    title: "How to Convert a PDF Resume to Word Without Breaking the Layout",
    description: "Check the PDF, convert it, then fix columns, bullets, dates and fonts so the Word resume looks right.",
    date: "October 21, 2026",
    readTime: "7 min read",
  },
  {
    slug: "remove-background-for-passport-or-profile-photo",
    title: "How to Remove the Background from a Photo for a Passport, ID or Profile Picture",
    description: "Shoot for clean edges, remove the background in your browser, and place the subject on white.",
    date: "October 21, 2026",
    readTime: "7 min read",
  },
  {
    slug: "merge-images-into-one-picture",
    title: "How to Merge Several Images into One Picture (Side by Side, Stacked or Grid)",
    description: "Choose a layout, set spacing and background, and export PNG or JPG for sharing or printing.",
    date: "October 21, 2026",
    readTime: "6 min read",
  },
  {
    slug: "resize-image-to-exact-pixels-for-websites",
    title: "How to Resize an Image to Exact Pixels for Websites, Social Media and Forms",
    description: "Pixels and file size are different. Keep proportions, resize down, and compress only when a KB limit applies.",
    date: "October 21, 2026",
    readTime: "7 min read",
  },
  {
    slug: "resize-photo-to-20kb-50kb-100kb",
    title: "How to Resize a Photo to 20KB, 50KB or 100KB for Online Form Upload",
    description: "Why portals ask for tiny files, what decides file size, and a step-by-step method to hit an exact KB limit without a blurry photo.",
    date: "October 21, 2026",
    readTime: "7 min read",
  },
  {
    slug: "passport-size-photo-requirements-india",
    title: "Passport Size Photo Requirements in India: Sizes, Pixels and How to Print at Home",
    description: "Common photo sizes (3.5x4.5 cm, 3x4 cm, 2.5x3.5 cm, 2x2 inch) with pixel dimensions, face and background rules, and correct home printing.",
    date: "October 21, 2026",
    readTime: "8 min read",
  },
  {
    slug: "resize-signature-for-online-application-forms",
    title: "How to Scan, Resize and Compress Your Signature for Online Application Forms",
    description: "Write, capture, crop and compress a clear signature that fits 10KB, 20KB or 50KB limits, with a checklist before you upload.",
    date: "October 21, 2026",
    readTime: "6 min read",
  },
  {
    slug: "photo-signature-upload-errors-and-fixes",
    title: "Photo or Signature Upload Failed? 9 Common Errors and How to Fix Them",
    description: "Wrong format, size too large or too small, sideways images, HEIC files and more. A simple fix for each common upload error.",
    date: "October 21, 2026",
    readTime: "7 min read",
  },
  {
    slug: "compress-pdf-for-form-upload",
    title: "How to Compress a PDF to Under 100KB, 200KB or 500KB for Form Uploads",
    description: "Scan settings, compression, splitting and merging to get certificates and ID proofs under a portal's PDF size limit.",
    date: "October 21, 2026",
    readTime: "8 min read",
  },
  {
    slug: "protect-pdf-with-password",
    title: "How to Protect PDF with Password Online Free (2026)",
    description: "Add AES-256 encryption to your PDF files in seconds. Secure confidential documents before sharing via email or cloud storage.",
    date: "July 22, 2026",
    readTime: "4 min read",
  },
  {
    slug: "unlock-pdf-remove-password",
    title: "How to Unlock PDF & Remove Password Online Free (2026)",
    description: "Remove password protection from PDFs you own. Unlock editing, printing, and copying restrictions instantly.",
    date: "July 22, 2026",
    readTime: "3 min read",
  },
  {
    slug: "convert-pdf-to-excel-free",
    title: "How to Convert PDF to Excel Online Free (2026)",
    description: "Extract tables and data from PDF files into editable Excel spreadsheets. Perfect for bank statements, invoices, and reports.",
    date: "July 22, 2026",
    readTime: "4 min read",
  },
  {
    slug: "convert-pdf-to-powerpoint",
    title: "How to Convert PDF to PowerPoint Online Free (2026)",
    description: "Turn PDF documents into editable PowerPoint slides. Reuse content in presentations without recreating from scratch.",
    date: "July 22, 2026",
    readTime: "4 min read",
  },
  {
    slug: "convert-word-to-pdf-free",
    title: "How to Convert Word to PDF Online Free (2026)",
    description: "Convert .docx documents to PDF with perfect formatting. Ideal for resumes, reports, contracts, and assignments.",
    date: "July 22, 2026",
    readTime: "3 min read",
  },
  {
    slug: "compress-powerpoint-reduce-size",
    title: "How to Compress PowerPoint Files Online Free (2026)",
    description: "Reduce large PPT/PPTX file sizes for email. Compress images and optimize presentations without losing quality.",
    date: "July 22, 2026",
    readTime: "4 min read",
  },
  {
    slug: "convert-ppt-to-pdf-free",
    title: "How to Convert PowerPoint to PDF Online Free (2026)",
    description: "Convert PPT slides to PDF for universal sharing. Preserve layouts, fonts, and images perfectly.",
    date: "July 22, 2026",
    readTime: "3 min read",
  },
  {
    slug: "merge-pdf-files-online",
    title: "How to Merge PDF Files Online Free Without Uploading (2026)",
    description: "Combine multiple PDFs into one document. 100% private — files never leave your browser. No sign-up, no limits.",
    date: "July 22, 2026",
    readTime: "4 min read",
  },
  {
    slug: "ocr-extract-text-from-images",
    title: "OCR: How to Extract Text from Images Online Free (2026)",
    description: "Extract text from photos, screenshots, and scanned documents using free OCR. Supports 100+ languages, runs locally.",
    date: "July 22, 2026",
    readTime: "5 min read",
  },
  {
    slug: "scan-to-pdf-phone-camera",
    title: "Scan Documents to PDF With Phone Camera — Free, No App (2026)",
    description: "Use your phone camera as a document scanner. Create clean PDFs with auto-enhancement. No app download needed.",
    date: "July 22, 2026",
    readTime: "4 min read",
  },
  {
    slug: "how-to-convert-pdf-to-word-free",
    title: "How to Convert PDF to Word Free Without Losing Formatting (2026)",
    description: "Step-by-step guide to converting PDF files to editable Word documents while preserving tables, images, and fonts. Free, no signup required.",
    date: "July 11, 2026",
    readTime: "5 min read",
  },
  {
    slug: "scan-documents-to-pdf-phone",
    title: "How to Scan Documents to PDF With Your Phone (Free, No App)",
    description: "Turn your phone camera into a document scanner. Scan papers, receipts, and documents to clean PDFs with edge detection and enhancement.",
    date: "July 11, 2026",
    readTime: "4 min read",
  },
  {
    slug: "image-compression-guide",
    title: "Image Compression Guide: JPEG vs PNG vs WebP vs AVIF (2026)",
    description: "Complete guide to image formats. Learn when to use each for the smallest file size with best quality.",
    date: "July 11, 2026",
    readTime: "6 min read",
  },
  {
    slug: "compress-pdf-without-uploading",
    title: "How to Compress PDF Without Uploading Files (2026)",
    description: "Learn how to reduce PDF file size for free without uploading your documents to any server. 100% private, works in your browser.",
    date: "July 3, 2025",
    readTime: "3 min read",
  },
  {
    slug: "remove-background-free",
    title: "Remove Image Background for Free — No Photoshop, No Sign-Up",
    description: "Step-by-step guide to removing backgrounds from any image using AI, directly in your browser. Free, no watermark, instant download.",
    date: "July 3, 2025",
    readTime: "4 min read",
  },
  {
    slug: "best-free-pdf-tools-2025",
    title: "5 Best Free Online PDF Tools That Work Without Sign-Up (2026)",
    description: "A comparison of free PDF tools that respect your privacy. No account needed, no file uploads — everything processes locally.",
    date: "July 3, 2025",
    readTime: "5 min read",
  },
];

export default function Blog() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="text-center mb-12">
        <h1 className="text-3xl sm:text-4xl font-bold mb-3">Blog</h1>
        <p className="text-[var(--muted-foreground)]">Tips, guides, and tutorials for working with files online</p>
      </div>

      <div className="space-y-6">
        {posts.map((post) => (
          <Link key={post.slug} href={`/blog/${post.slug}`} className="block group">
            <article className="p-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:shadow-lg hover:border-[var(--primary)]/30 transition-all">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center flex-shrink-0 mt-1">
                  <FileText className="w-5 h-5 text-white" />
                </div>
                <div className="flex-1">
                  <h2 className="text-lg sm:text-xl font-bold group-hover:text-[var(--primary)] transition-colors">{post.title}</h2>
                  <p className="text-sm text-[var(--muted-foreground)] mt-1">{post.description}</p>
                  <div className="flex items-center gap-3 mt-3 text-xs text-[var(--muted-foreground)]">
                    <span>{post.date}</span>
                    <span>•</span>
                    <span>{post.readTime}</span>
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-[var(--muted-foreground)] group-hover:text-[var(--primary)] transition-colors flex-shrink-0 mt-2" />
              </div>
            </article>
          </Link>
        ))}
      </div>
    </div>
  );
}
