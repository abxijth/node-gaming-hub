import { useState } from 'react';
import { DoorOpen, Gamepad2, Gauge, ImageIcon, Play } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type VenueScene = 'room' | 'playstation' | 'racing' | 'entrance';

const scenes = {
  room: { icon: ImageIcon, gradient: 'from-violet-950 via-slate-900 to-indigo-900' },
  playstation: { icon: Gamepad2, gradient: 'from-indigo-950 via-slate-900 to-blue-900' },
  racing: { icon: Gauge, gradient: 'from-slate-950 via-slate-900 to-teal-900' },
  entrance: { icon: DoorOpen, gradient: 'from-slate-950 via-violet-950 to-slate-800' },
};

function MediaPlaceholder({ scene, kind }: {
  scene: VenueScene;
  kind: 'Photo' | 'Video';
}) {
  const Icon = scenes[scene].icon;
  return (
    <div className={cn('relative grid h-full w-full place-items-center overflow-hidden bg-gradient-to-br', scenes[scene].gradient)}>
      <div aria-hidden="true" className="absolute inset-0 opacity-40 [background-image:linear-gradient(to_right,#ffffff18_1px,transparent_1px),linear-gradient(to_bottom,#ffffff18_1px,transparent_1px)] [background-size:28px_28px]" />
      <span className="absolute left-3 top-3 z-10 rounded border border-white/20 bg-black/50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/90">
        {kind} placeholder
      </span>
      <span className="relative grid size-12 place-items-center rounded-full border border-white/25 bg-black/30 text-white/85 sm:size-14">
        <Icon aria-hidden="true" className="size-6" />
      </span>
    </div>
  );
}

export function VenuePhoto({ scene, title, src, className }: {
  scene: VenueScene;
  title: string;
  src?: string | null;
  className?: string;
}) {
  return (
    <figure className={cn('flex w-full min-w-0 flex-col overflow-hidden rounded-lg border bg-card', className)}>
      <div className="relative aspect-video w-full overflow-hidden bg-black/40">
        {src ? <img src={src} alt={title} loading="lazy" decoding="async" className="absolute inset-0 size-full object-contain" />
          : <MediaPlaceholder scene={scene} kind="Photo" />}
      </div>
      <figcaption className="border-t px-3 py-2.5 text-sm font-medium sm:px-4">{title}</figcaption>
    </figure>
  );
}

export function SetupWalkthrough({ scene, title, photoUrl, videoUrl }: {
  scene: 'playstation' | 'racing';
  title: string;
  photoUrl?: string | null;
  videoUrl?: string;
}) {
  const [previewing, setPreviewing] = useState(false);
  const [playing, setPlaying] = useState(false);

  function stopPreview() {
    setPreviewing(false);
    setPlaying(false);
  }

  return (
    <Dialog onOpenChange={(open) => { if (open) stopPreview(); }}>
      <DialogTrigger asChild>
        <button type="button" aria-label={`${title} walkthrough`}
          className="relative block aspect-video w-full overflow-hidden rounded-lg border bg-background text-left transition-colors hover:border-primary/60"
          onPointerEnter={(event) => {
            if (videoUrl && event.pointerType === 'mouse' &&
              window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) {
              setPreviewing(true);
            }
          }}
          onPointerLeave={stopPreview}>
          {photoUrl ? <img src={photoUrl} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-contain" />
            : <MediaPlaceholder scene={scene} kind="Photo" />}
          {previewing && videoUrl && (
            <video src={videoUrl} muted autoPlay loop playsInline aria-hidden="true" onPlaying={() => setPlaying(true)}
              className={cn('pointer-events-none absolute inset-0 size-full object-cover transition-opacity', playing ? 'opacity-100' : 'opacity-0')} />
          )}
          <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-md border border-white/20 bg-black/75 px-2.5 py-1.5 text-xs font-semibold text-white">
            <Play aria-hidden="true" className="size-3.5 fill-current" /> Walkthrough
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">{title} walkthrough</DialogTitle>
          <DialogDescription>{videoUrl ? 'Take a closer look at the setup.' : 'A short clip of the actual setup will play here when the footage is added.'}</DialogDescription>
        </DialogHeader>
        <div className="aspect-video overflow-hidden rounded-md border bg-black">
          {videoUrl ? <video src={videoUrl} poster={photoUrl ?? undefined} controls autoPlay playsInline
            aria-label={`${title} setup video`} className="size-full object-contain" />
            : <MediaPlaceholder scene={scene} kind="Video" />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
