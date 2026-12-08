import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { NdaSigning } from "@/components/nda/nda-signing";

const steps = [
  { number: "1", label: "Read the agreement" },
  { number: "2", label: "Add your details and signature" },
  { number: "3", label: "Get the signed PDF by email" },
];

export default function NdaPage() {
  return (
    <main className="min-h-screen bg-[#0a0a12]">
      <Navbar />

      <section className="relative pt-32 pb-10 px-6 overflow-hidden">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[#27AAE1]/10 rounded-full blur-[150px]" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-[#2B3990]/15 rounded-full blur-[150px]" />
        </div>

        <div className="relative z-10 max-w-6xl mx-auto">
          <p className="text-[#27AAE1] font-medium mb-4 tracking-wide">Mutual NDA</p>
          <h1 className="text-4xl md:text-5xl font-semibold mb-5 tracking-tight leading-[1.1] text-balance">
            Sign our mutual <span className="text-[#27AAE1]">NDA</span>
          </h1>
          <p className="text-lg text-gray-300 max-w-2xl leading-relaxed">
            Aaron has already signed. Add your details and signature, and a PDF signed by
            both parties lands in your inbox. It takes about two minutes.
          </p>

          <ol className="mt-8 flex flex-col sm:flex-row gap-3 sm:gap-6 text-sm text-gray-300">
            {steps.map((step) => (
              <li key={step.number} className="flex items-center gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#262466] text-[#27AAE1] font-semibold">
                  {step.number}
                </span>
                {step.label}
              </li>
            ))}
          </ol>

          {/* On phones the form sits below the full agreement, so offer a shortcut. */}
          <a
            href="#sign"
            className="mt-6 inline-flex items-center text-sm font-medium text-[#27AAE1] underline underline-offset-4 hover:text-white lg:hidden"
          >
            Already read it? Skip to the signature form
          </a>
        </div>
      </section>

      <section className="relative z-10 px-4 sm:px-6 pb-24">
        <div className="max-w-6xl mx-auto">
          <NdaSigning />
        </div>
      </section>

      <Footer />
    </main>
  );
}
