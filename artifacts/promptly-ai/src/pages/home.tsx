import { PromptGenerator } from "@/components/prompt-generator";
import { DaisyAssistant } from "@/components/daisy-assistant";

export default function Home() {
  return (
    <div className="min-h-[100dvh] w-full bg-background relative overflow-hidden flex flex-col">
      {/* Background ambient effects */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-primary/20 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[30%] h-[30%] rounded-full bg-primary/10 blur-[100px] pointer-events-none" />
      
      {/* Noise texture overlay */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.03] z-50 mix-blend-overlay" style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=%220 0 200 200%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.65%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22/%3E%3C/svg%3E")' }} />

      <main className="flex-1 relative z-10 py-12 md:py-24 px-4 flex flex-col items-center justify-start">
        <PromptGenerator />
      </main>

      {/* Daisy AI Assistant — floats globally over the app */}
      <DaisyAssistant />
    </div>
  );
}
