import { useId } from 'react';
import {
  BookOpenText,
  Briefcase,
  Building2,
  Calculator,
  Clapperboard,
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
  Shirt,
} from 'lucide-react';
import type { AiToolDefinition } from '../data/tools';

export function BrandMark({
  compact = false,
  showTagline = false,
}: {
  compact?: boolean;
  showTagline?: boolean;
}) {
  const gradId = useId();

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#101629" />
            <stop offset="55%" stopColor="#8055F7" />
            <stop offset="100%" stopColor="#16C7DF" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill={`url(#${gradId})`} />
        <rect
          x="0.75"
          y="0.75"
          width="30.5"
          height="30.5"
          rx="7.25"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.5"
        />
        <path
          d="M8.5 21.5V10.5L13.25 16.5L16 12.75L18.75 16.5L23.5 10.5V21.5"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="inline-flex flex-col leading-none">
          <span className="font-display text-lg font-bold tracking-tight text-[#101629] dark:text-white">
            M2M <span className="m2m-gradient-text">AI</span>
          </span>
          {showTagline && (
            <span className="text-[10px] font-medium tracking-wide text-[#525E7A] dark:text-[#A4ADC2] mt-0.5">
              Everything in One Platform.
            </span>
          )}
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
    case 'studio':
      return <Clapperboard className={className} />;
    case 'fashion':
      return <Shirt className={className} />;
    case 'architecture':
      return <Building2 className={className} />;
    case 'storyverse':
      return <BookOpenText className={className} />;
    case 'accountant':
      return <Calculator className={className} />;
  }
}
