"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Mrs_Saint_Delafield } from "next/font/google";
import { track } from "@vercel/analytics";
import { AlertCircle, CheckCircle, Download, Loader2, PenLine, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NDA_CONFIG, formatAgreementDate } from "@/lib/nda/config";
import { CONSENT_STATEMENT, buildAgreement } from "@/lib/nda/content";
import { SignaturePad } from "@/components/nda/signature-pad";

// Script face for typed signatures. The PDF embeds the same font.
const signatureFont = Mrs_Saint_Delafield({
  weight: "400",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

type SignatureMode = "drawn" | "typed";
type Status = "idle" | "loading" | "success" | "error";
type SignedResult = { documentId: string; filename: string; emailed: boolean; pdfUrl: string };

const inputClass = "bg-[#0a0a12] border-[#262466] focus:border-[#27AAE1] h-12 text-white";
const labelClass = "block text-sm font-medium mb-2 text-gray-300";

export function NdaSigning() {
  const formId = useId();
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [mode, setMode] = useState<SignatureMode>("drawn");
  const [drawnSignature, setDrawnSignature] = useState<string | null>(null);
  const [typedSignature, setTypedSignature] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<SignedResult | null>(null);

  // Today's date is set after mount so server and browser render the same HTML.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    setToday(formatAgreementDate(new Date()));
  }, []);

  // Free the generated PDF link when the component goes away.
  useEffect(() => {
    return () => {
      if (result?.pdfUrl) URL.revokeObjectURL(result.pdfUrl);
    };
  }, [result]);

  // Once the person edits anything, an old error message no longer applies.
  useEffect(() => {
    setStatus((current) => (current === "error" ? "idle" : current));
  }, [name, company, title, email, mode, drawnSignature, typedSignature, consent]);

  // On phones the form sits below the full agreement. Track when the form is
  // still below the screen so a "Sign" bar can offer a one-tap jump to it.
  const panelRef = useRef<HTMLElement>(null);
  const [formBelowScreen, setFormBelowScreen] = useState(false);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      setFormBelowScreen(!entry.isIntersecting && entry.boundingClientRect.top > 0);
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  function jumpToForm() {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panelRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  const counterparty = company.trim() || name.trim();
  const agreement = useMemo(
    () =>
      buildAgreement({
        counterparty: counterparty || "[your name or company]",
        effectiveDate: today ?? "the date of signing",
      }),
    [counterparty, today],
  );

  const hasSignature = mode === "drawn" ? Boolean(drawnSignature) : typedSignature.trim().length >= 2;
  const signed = status === "success" && result;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (status === "loading") return;

    if (name.trim().length < 2) return fail("Enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return fail("Enter a valid email address.");
    if (!hasSignature) {
      return fail(mode === "drawn" ? "Draw your signature in the box." : "Type your name to sign.");
    }
    if (!consent) return fail("Check the box to agree before signing.");

    setStatus("loading");
    setError("");

    try {
      const response = await fetch("/api/nda", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          company,
          title,
          email,
          website,
          consent,
          signature:
            mode === "drawn"
              ? { mode: "drawn", dataUrl: drawnSignature }
              : { mode: "typed", text: typedSignature },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        return fail(data.error || "Something went wrong. Please try again.");
      }

      const bytes = Uint8Array.from(atob(data.pdfBase64), (char) => char.charCodeAt(0));
      const pdfUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setResult({ documentId: data.documentId, filename: data.filename, emailed: data.emailed, pdfUrl });
      setStatus("success");
      track("nda_signed", { signature_mode: mode });
    } catch {
      fail("We could not reach the server. Check your connection and try again.");
    }
  }

  function fail(message: string) {
    setError(message);
    setStatus("error");
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
      {/* The agreement, shown as a document */}
      <article
        aria-label="Mutual Non-Disclosure Agreement"
        className="rounded-xl bg-white text-[#1c1c26] shadow-2xl shadow-black/40 px-6 py-8 sm:px-10 sm:py-10"
      >
        <header className="flex items-center justify-between gap-4 border-b-2 border-[#27AAE1] pb-5">
          {/* Official logo file. Do not swap for a drawn or generated mark. */}
          <img
            src="/images/nda/truax-logo-black.png"
            alt="Truax Marketing"
            width={320}
            height={56}
            className="h-6 w-auto"
          />
          <span className="text-[11px] uppercase tracking-[0.12em] text-gray-500">
            {signed ? result.documentId : "Ready to sign"}
          </span>
        </header>

        <h2 className="mt-8 text-2xl sm:text-[28px] font-semibold tracking-tight text-[#262466]">
          {agreement.title}
        </h2>

        <div className="mt-4 space-y-4 text-[14.5px] leading-[1.7]">
          <p>{agreement.intro}</p>

          <h3 className="pt-2 text-center text-xs font-semibold tracking-[0.14em] text-[#262466]">
            {agreement.recitalHeading}
          </h3>
          {agreement.recital.map((paragraph) => (
            <p key={paragraph.slice(0, 40)}>{paragraph}</p>
          ))}

          <ol className="space-y-4">
            {agreement.clauses.map((clause, index) => (
              <li key={clause.slice(0, 40)} className="flex gap-3">
                <span className="w-5 shrink-0 font-semibold text-[#262466]">{index + 1}.</span>
                <span>{clause}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* Signature block */}
        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          <SignatureColumn
            party={NDA_CONFIG.truaxLegalName}
            name={NDA_CONFIG.truaxSignerName}
            title={NDA_CONFIG.truaxSignerTitle}
            date={today ?? ""}
          >
            <img
              src="/images/nda/aaron-truax-signature.png"
              alt={`Signature of ${NDA_CONFIG.truaxSignerName}`}
              width={542}
              height={192}
              className="h-14 w-auto"
            />
          </SignatureColumn>

          <SignatureColumn
            party={counterparty || "Your name or company"}
            name={name.trim()}
            title={title.trim()}
            date={hasSignature ? today ?? "" : ""}
          >
            {mode === "drawn" && drawnSignature ? (
              <img src={drawnSignature} alt="Your signature" className="h-14 w-auto max-w-full object-contain object-left" />
            ) : mode === "typed" && typedSignature.trim() ? (
              <span className={`${signatureFont.className} block truncate pr-2 text-[40px] leading-[56px]`}>
                {typedSignature}
              </span>
            ) : (
              <span className="text-sm text-gray-400">Your signature appears here</span>
            )}
          </SignatureColumn>
        </div>
      </article>

      {/* Signing panel */}
      {/* On desktop the panel stays in view and scrolls on its own if the screen is short. */}
      <aside
        ref={panelRef}
        id="sign"
        className="scroll-mt-28 lg:sticky lg:top-28 lg:max-h-[calc(100vh-8.5rem)] lg:overflow-y-auto lg:rounded-2xl"
      >
        {signed ? (
          <div
            role="status"
            className="rounded-2xl border border-[#27AAE1]/40 bg-gradient-to-br from-[#262466] to-[#0a0a12] p-7"
          >
            <div className="flex size-12 items-center justify-center rounded-xl bg-[#27AAE1]/20">
              <CheckCircle className="size-6 text-[#27AAE1]" aria-hidden="true" />
            </div>
            <h2 className="mt-5 text-2xl font-semibold tracking-tight">Signed by both parties</h2>
            <p className="mt-3 text-gray-300 leading-relaxed">
              {result.emailed ? (
                <>
                  We emailed the signed PDF to <span className="text-white font-medium">{email.trim()}</span>. You can
                  also download it now.
                </>
              ) : (
                <>We could not email your copy, so download the signed PDF now and keep it for your records.</>
              )}
            </p>
            <dl className="mt-5 rounded-lg border border-[#262466] bg-[#0a0a12]/60 px-4 py-3 text-sm">
              <dt className="text-gray-400">Document ID</dt>
              <dd className="mt-0.5 font-mono text-white">{result.documentId}</dd>
            </dl>
            <Button
              asChild
              className="mt-6 h-12 w-full bg-[#27AAE1] text-[#0a0a12] font-semibold hover:bg-[#27AAE1]/90"
            >
              <a href={result.pdfUrl} download={result.filename}>
                <Download className="mr-2 size-4" aria-hidden="true" />
                Download signed PDF
              </a>
            </Button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="rounded-2xl border border-[#262466] bg-[#12121f] p-6 sm:p-7 space-y-5"
          >
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Sign the agreement</h2>
              <p className="mt-1 text-sm text-gray-400">
                Your details fill in the document as you type.
              </p>
            </div>

            <div>
              <label htmlFor={`${formId}-name`} className={labelClass}>
                Full name
              </label>
              <Input
                id={`${formId}-name`}
                type="text"
                autoComplete="name"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={`${formId}-company`} className={labelClass}>
                Company <span className="text-gray-500 font-normal">(leave blank to sign as an individual)</span>
              </label>
              <Input
                id={`${formId}-company`}
                type="text"
                autoComplete="organization"
                maxLength={120}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={`${formId}-title`} className={labelClass}>
                Title <span className="text-gray-500 font-normal">(optional)</span>
              </label>
              <Input
                id={`${formId}-title`}
                type="text"
                autoComplete="organization-title"
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={`${formId}-email`} className={labelClass}>
                Email
              </label>
              <Input
                id={`${formId}-email`}
                type="email"
                autoComplete="email"
                required
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby={`${formId}-email-help`}
                className={inputClass}
              />
              <p id={`${formId}-email-help`} className="mt-1.5 text-xs text-gray-500">
                Your signed copy goes to this address.
              </p>
            </div>

            {/* Honeypot: hidden from people, tempting to bots */}
            <div className="hidden" aria-hidden="true">
              <label>
                Website
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </label>
            </div>

            <fieldset>
              <legend className={labelClass}>Signature</legend>
              <div role="group" aria-label="Signature method" className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-[#0a0a12] p-1">
                <ModeTab active={mode === "drawn"} onClick={() => setMode("drawn")} icon={PenLine} label="Draw" />
                <ModeTab active={mode === "typed"} onClick={() => setMode("typed")} icon={Type} label="Type" />
              </div>

              {/* Both stay mounted so switching tabs never erases a drawing. */}
              <div className={mode === "drawn" ? "" : "hidden"}>
                <SignaturePad onChange={setDrawnSignature} disabled={status === "loading"} />
              </div>
              <div className={mode === "typed" ? "" : "hidden"}>
                <label htmlFor={`${formId}-typed`} className="sr-only">
                  Type your full name to sign
                </label>
                <Input
                  id={`${formId}-typed`}
                  type="text"
                  placeholder="Type your full name"
                  maxLength={80}
                  value={typedSignature}
                  onChange={(e) => setTypedSignature(e.target.value)}
                  className={inputClass}
                />
                <div className="mt-3 flex h-20 items-center overflow-hidden rounded-lg border border-[#262466] bg-white px-4 text-[#14141c]">
                  {typedSignature.trim() ? (
                    <span className={`${signatureFont.className} truncate pr-2 text-[44px] leading-none`}>
                      {typedSignature}
                    </span>
                  ) : (
                    <span className="text-sm text-gray-400">Your typed signature previews here</span>
                  )}
                </div>
              </div>
            </fieldset>

            <label className="flex items-start gap-3 text-sm text-gray-300 leading-relaxed cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 size-4 shrink-0 rounded border-[#262466] accent-[#27AAE1]"
              />
              <span>{CONSENT_STATEMENT}</span>
            </label>

            {status === "error" && error && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={status === "loading"}
              className="h-12 w-full bg-[#27AAE1] text-[#0a0a12] font-semibold hover:bg-[#27AAE1]/90"
            >
              {status === "loading" ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                  Signing
                </>
              ) : (
                "Sign and send my copy"
              )}
            </Button>

            <p className="text-xs text-gray-500 leading-relaxed">
              We record the date, time, and IP address of your signature and print them on the signed document.
            </p>
          </form>
        )}
      </aside>

      {/* Phones only: a bar pinned to the bottom of the screen while the form is still below. */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#262466] bg-[#0a0a12]/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur transition-transform duration-200 lg:hidden ${
          formBelowScreen ? "translate-y-0" : "pointer-events-none translate-y-full"
        }`}
        aria-hidden={!formBelowScreen}
      >
        <Button
          type="button"
          onClick={jumpToForm}
          tabIndex={formBelowScreen ? 0 : -1}
          className="h-12 w-full bg-[#27AAE1] text-[#0a0a12] font-semibold hover:bg-[#27AAE1]/90"
        >
          <PenLine className="mr-2 size-4" aria-hidden="true" />
          Sign this agreement
        </Button>
      </div>
    </div>
  );
}

function ModeTab({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-9 items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27AAE1] ${
        active ? "bg-[#262466] text-white" : "text-gray-400 hover:text-white"
      }`}
    >
      <Icon className="size-4" />
      {label}
    </button>
  );
}

function SignatureColumn({
  party,
  name,
  title,
  date,
  children,
}: {
  party: string;
  name: string;
  title: string;
  date: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-semibold">{party}</p>
      <div className="mt-2 flex h-16 items-end border-b border-[#1c1c26] pb-1 overflow-hidden">{children}</div>
      <p className="mt-1 text-[11px] text-gray-500">Signature</p>
      <dl className="mt-2 grid grid-cols-[3rem_1fr] gap-y-1 text-sm">
        <dt className="text-gray-500">Name</dt>
        <dd className="min-h-5 truncate">{name}</dd>
        <dt className="text-gray-500">Title</dt>
        <dd className="min-h-5 truncate">{title}</dd>
        <dt className="text-gray-500">Date</dt>
        <dd className="min-h-5 truncate">{date}</dd>
      </dl>
    </div>
  );
}
