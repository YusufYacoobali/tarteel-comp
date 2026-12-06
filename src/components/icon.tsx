import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Ellipsis,
  Eye,
  Headphones,
  Library,
  Mic,
  Minus,
  Moon,
  Plus,
  Search,
  Settings2,
  Square,
  Sun,
  X,
} from "lucide-react-native";
const icons = {
  activity: Activity,
  arrow: ArrowRight,
  back: ArrowLeft,
  bookmark: Bookmark,
  book: BookOpen,
  practice: BookOpenCheck,
  check: Check,
  down: ChevronDown,
  previous: ChevronRight,
  next: ChevronLeft,
  help: CircleHelp,
  more: Ellipsis,
  eye: Eye,
  listen: Headphones,
  library: Library,
  mic: Mic,
  minus: Minus,
  moon: Moon,
  plus: Plus,
  search: Search,
  settings: Settings2,
  stop: Square,
  sun: Sun,
  close: X,
};
export type IconName = keyof typeof icons;
export function Icon({
  name,
  color,
  size = 22,
  filled = false,
}: {
  name: IconName;
  color: string;
  size?: number;
  filled?: boolean;
}) {
  const Glyph = icons[name];
  return (
    <Glyph
      color={color}
      size={size}
      strokeWidth={1.7}
      fill={filled ? color : "none"}
    />
  );
}
