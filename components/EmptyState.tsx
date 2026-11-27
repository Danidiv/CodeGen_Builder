"use client";

import { ArrowRight, ArrowUpRight, LayoutTemplate, Sparkles, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import type { Attachment } from "@/lib/attachments";
import type { ProjectMeta } from "@/lib/projects";
import type { Thumb } from "@/lib/thumb";
import { TEMPLATES, type Template } from "@/lib/templates";
import { Brand } from "./Brand";
import ChatInput from "./ChatInput";
import { START_CARDS } from "./icons";
import { projectCover } from "@/lib/thumb";

type Props = {
  loading: boolean;
  onSend: (text: string, attachments?: Attachment[]) => void;
  onStop: () => void;
  styleId: string;
  onStyle: (id: string) => void;
  onTemplate: (id: string) => void;
  projects?: ProjectMeta[];
  onOpenProject?: (id: string) => void;
  onDeleteProject?: (id: string) => void;
  bg: string;
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

function ProjectCover({ thumb }: { thumb?: Thumb | null }) {
  const [broken, setBroken] = useState(false);
  const { img, shot, background } = projectCover(thumb);
  return (
    <span className="relative block aspect-[16/9] w-full overflow-hidden" style={{ background }}>
      {shot ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shot} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
      ) : img && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-white/60" aria-hidden>
          <LayoutTemplate size={28} />
        </span>
      )}
    </span>
  );
}

const templateLooks: Record<string, { background: string; accent: string }> = {
  ecommerce: { background: "radial-gradient(ellipse at 70% 15%, #664220, #17120e 65%)", accent: "#f7b76b" },
  business: { background: "radial-gradient(ellipse at 75% 15%, #204f5b, #101719 65%)", accent: "#77d1d0" },
  blog: { background: "radial-gradient(ellipse at 70% 10%, #542d52, #17111b 65%)", accent: "#e6a8dc" },
  portfolio: { background: "radial-gradient(ellipse at 70% 10%, #344d8a, #10131d 65%)", accent: "#9bb9ff" },
  elearning: { background: "radial-gradient(ellipse at 70% 10%, #4d4930, #18170f 65%)", accent: "#e5d779" },
  saas: { background: "radial-gradient(ellipse at 70% 10%, #46357a, #15111f 65%)", accent: "#b9a2ff" },
};

const templateImages: Record<string, string> = {
  ecommerce: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1200&q=85",
  business: "https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=1200&q=85",
  blog: "https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1200&q=85",
  portfolio: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=1200&q=85",
  elearning: "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1200&q=85",
  saas: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=85",
};

function TemplateCard({ template, loading, onSelect, featured }: { template: Template; loading: boolean; onSelect: (id: string) => void; featured?: boolean }) {
  const [imageFailed, setImageFailed] = useState(false);
  const look = templateLooks[template.id] ?? templateLooks.saas;
  return (
    <button
      type="button"
      disabled={loading}
      onClick={() => onSelect(template.id)}
      aria-label={`Use ${template.name} template`}
      className="group min-w-0 overflow-hidden rounded-xl border border-white/10 bg-[#111] text-left transition duration-200 hover:-translate-y-1 hover:border-white/25 hover:bg-[#151515] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="relative block aspect-[1.65/1] overflow-hidden" style={{ background: look.background }}>
        {!imageFailed && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={templateImages[template.id]}
            alt={`${template.name} website template preview`}
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
          />
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/20" />
        <span className="absolute inset-x-4 top-4 flex items-center justify-between text-[9px] font-medium uppercase tracking-[.2em] text-white/80 sm:inset-x-5 sm:top-5">
          <span className="rounded-full border border-white/25 bg-black/30 px-2.5 py-1 backdrop-blur">{template.name.split(/[ /]/)[0]}</span>
          {featured && <span className="rounded-full border border-white/25 bg-black/35 px-2.5 py-1 backdrop-blur">Featured</span>}
        </span>
        <span className="absolute inset-x-4 bottom-4 text-left sm:inset-x-5 sm:bottom-5">
          <span className="block text-xl font-semibold leading-tight tracking-tight text-white drop-shadow sm:text-2xl">{template.name}</span>
          <span className="mt-2 flex items-center gap-2 text-xs text-white/75">
            <i className="h-1.5 w-8 rounded-full" style={{ background: look.accent }} />
            {template.description}
          </span>
        </span>
      </span>
      <span className="flex items-center justify-between gap-3 p-3 sm:p-4">
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-white">{template.name}</span>
          <span className="mt-1 block truncate text-xs text-white/45">{template.description}</span>
        </span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 text-white/60 transition group-hover:border-white/25 group-hover:bg-white/10 group-hover:text-white" aria-hidden>
          <ArrowUpRight size={15} />
        </span>
      </span>
    </button>
  );
}

function SectionHeading({ title, description, href }: { title: string; description: string; href: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-white sm:text-xl">{title}</h2>
        <p className="mt-1 text-sm text-white/45">{description}</p>
      </div>
      <a href={href} className="inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 text-xs text-white/65 transition hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70">
        Explore <ArrowRight size={13} />
      </a>
    </div>
  );
}

export default function EmptyState({ loading, onSend, onStop, styleId, onStyle, onTemplate, projects = [], onOpenProject, onDeleteProject, bg }: Props) {
  const [input, setInput] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const featuredTemplates = TEMPLATES.slice(0, 3);
  const moreTemplates = TEMPLATES.slice(3);

  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto" style={{ background: bg }}>
      <main className="mx-auto w-full max-w-[1440px] px-4 pb-8 sm:px-7 lg:px-10">
        <nav aria-label="Home sections" className="flex h-12 items-center justify-between border-b border-white/[0.07] text-xs sm:h-14 sm:text-sm">
          <div className="flex items-center gap-5 sm:gap-8">
            <a href="#create" className="font-medium text-white">Create</a>
            <a href="#templates" className="text-white/50 transition hover:text-white">Templates</a>
            {projects.length > 0 && <a href="#projects" className="text-white/50 transition hover:text-white">Your projects</a>}
          </div>
          <a href="#create" className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-white/75 transition hover:bg-white/10 hover:text-white">
            Start building <ArrowUpRight size={13} />
          </a>
        </nav>

        <section id="create" className="relative mx-auto flex max-w-[850px] flex-col items-center pb-12 pt-16 text-center sm:pb-16 sm:pt-24">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-white/65">
            <Sparkles size={13} className="text-violet-300" /> Your idea, built with AI
          </span>
          <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] tracking-[-0.045em] text-white sm:text-6xl lg:text-7xl">
            Create something <span className="text-white/55">remarkable.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-6 text-white/55 sm:text-base">
            Describe what you have in mind. Get a real website, working code, and a live preview in seconds.
          </p>
          <div className="mt-8 w-full max-w-[700px] rounded-2xl border border-white/[0.12] bg-[#101010]/95 p-2 shadow-[0_24px_100px_rgba(0,0,0,.4)] ring-1 ring-white/[0.03] sm:mt-10 sm:p-3">
            <ChatInput
              large
              menuDown
              value={input}
              onChange={setInput}
              loading={loading}
              onSend={onSend}
              onStop={onStop}
              styleId={styleId}
              onStyle={onStyle}
              textareaRef={ref}
            />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {START_CARDS.slice(0, 4).map(({ id, name, Icon, prompt }) => (
              <button
                key={id}
                type="button"
                disabled={loading}
                onClick={() => {
                  setInput(prompt);
                  ref.current?.focus();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1.5 text-xs text-white/55 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 disabled:opacity-40"
              >
                <Icon size={12} /> {name}
              </button>
            ))}
          </div>
        </section>

        <section id="templates" className="scroll-mt-6 border-t border-white/[0.07] py-8 sm:py-10">
          <SectionHeading title="Featured templates" description="A polished head start for your next idea." href="#more-templates" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
            {featuredTemplates.map((template) => (
              <TemplateCard key={template.id} template={template} loading={loading} onSelect={onTemplate} featured />
            ))}
          </div>
        </section>

        <section id="more-templates" className="scroll-mt-6 border-t border-white/[0.07] py-8 sm:py-10">
          <SectionHeading title="More ways to start" description="Pick a layout, then make every detail your own." href="#create" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
            {moreTemplates.map((template) => (
              <TemplateCard key={template.id} template={template} loading={loading} onSelect={onTemplate} />
            ))}
          </div>
        </section>

        {projects.length > 0 && (
          <section id="projects" aria-label="Your projects" className="scroll-mt-6 border-t border-white/[0.07] py-8 sm:py-10">
            <SectionHeading title="Your projects" description="Pick up where you left off." href="#create" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {projects.map((p) => (
                <div key={p.id} className="group relative">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onOpenProject?.(p.id)}
                    className="block w-full text-left focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span className="block overflow-hidden rounded-xl border border-white/10 transition-colors group-hover:border-white/30 group-focus-within:ring-2 group-focus-within:ring-indigo-400/70">
                      <ProjectCover thumb={p.thumb} />
                    </span>
                    <span className="mt-2 block truncate text-sm font-medium text-white/90">{p.name}</span>
                    <span className="block text-xs text-white/40">Edited {formatDate(p.updated_at)}</span>
                  </button>
                  {onDeleteProject && (
                    <button
                      type="button"
                      aria-label={`Delete ${p.name}`}
                      data-tip="Delete project"
                      disabled={loading}
                      onClick={() => onDeleteProject(p.id)}
                      className="icon-btn tip tip-right absolute right-2 top-2 bg-black/50 opacity-0 hover:bg-black/70 hover:text-red-300 focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="mx-3 mb-3 rounded-2xl border border-white/[0.09] bg-black/25 px-5 py-8 sm:mx-6 sm:px-8 sm:py-10 lg:mx-10">
        <div className="mx-auto grid max-w-[1360px] gap-8 sm:grid-cols-2 lg:grid-cols-[1.7fr_1fr_1fr_1fr]">
          <div className="max-w-sm">
            <a href="#create" className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-white">
              <Brand size={30} className="text-lg" />
            </a>
            <p className="mt-4 text-sm leading-6 text-white/45">Turn a simple idea into a website you can preview, customize, and make your own.</p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[.16em] text-white/70">Build</h2>
            <div className="mt-3 flex flex-col items-start gap-2 text-sm text-white/45">
              <a className="hover:text-white" href="#create">Create a project</a>
              <a className="hover:text-white" href="#templates">Browse templates</a>
              {projects.length > 0 && <a className="hover:text-white" href="#projects">Your projects</a>}
            </div>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[.16em] text-white/70">Resources</h2>
            <div className="mt-3 flex flex-col items-start gap-2 text-sm text-white/45">
              <a className="hover:text-white" href="#more-templates">Getting started</a>
              <a className="hover:text-white" href="#templates">Template gallery</a>
            </div>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[.16em] text-white/70">About</h2>
            <p className="mt-3 text-sm leading-6 text-white/45">Made for turning your ideas into something real.</p>
          </div>
        </div>
        <div className="mx-auto mt-8 flex max-w-[1360px] flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-5 text-xs text-white/35">
          <span>© {new Date().getFullYear()} NEXA AI</span>
          <a href="#create" className="inline-flex items-center gap-1.5 transition hover:text-white/70">Back to top <ArrowUpRight size={12} /></a>
        </div>
      </footer>
    </div>
  );
}
