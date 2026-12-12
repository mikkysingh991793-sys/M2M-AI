import {
  Briefcase,
  Cpu,
  FileSpreadsheet,
  FileText,
  Film,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Languages,
  MessageSquare,
  Mic,
  Music,
  PenTool,
  PlaySquare,
  Share2,
} from 'lucide-react';
import type { AiToolDefinition } from '../data/tools';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="28"
          height="28"
          rx="7"
          className="fill-slate-900 dark:fill-blue-600"
        />
        <path
          d="M7 19.5V8.5L11.5 14L14 10.8L16.5 14L21 8.5V19.5"
          stroke="white"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
          M2M AI
        </span>
      )}
    </span>
  );
}

export function ToolIcon({
  toolId,
  className = 'w-4 h-4',
}: {
  toolId: AiToolDefinition['id'];
  className?: string;
}) {
  switch (toolId) {
    case 'chat':
      return <MessageSquare className={className} />;
    case 'writing':
      return <PenTool className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    case 'video':
      return <Film className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'business':
      return <Briefcase className={className} />;
    case 'excel':
      return <FileSpreadsheet className={className} />;
    case 'study':
      return <GraduationCap className={className} />;
    case 'translation':
      return <Languages className={className} />;
    case 'social':
      return <Share2 className={className} />;
    case 'voice':
      return <Mic className={className} />;
    case 'ultron':
      return <Cpu className={className} />;
    case 'browser':
      return <Globe className={className} />;
    case 'pdf':
      return <FileText className={className} />;
    case 'm2mtube':
      return <PlaySquare className={className} />;
  }
}
