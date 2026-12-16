import React, { useMemo, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Heart,
  HelpCircle,
  Layers,
  Paintbrush,
  Search,
  Upload,
} from 'lucide-react';
import {
  FABRIC_LIBRARY_ITEMS,
  FASHION_ACADEMY_LESSONS,
  FASHION_ACADEMY_QUIZZES,
  type FabricItem,
} from '../../data/fashionCatalog';

export interface CustomFabricUpload {
  id: string;
  name: string;
  dataUrl: string;
  gsmNote: string;
}

export const FashionFabricLibrary: React.FC<{
  selectedFabricId: string;
  favoriteIds: string[];
  customUploads: CustomFabricUpload[];
  onToggleFavorite: (id: string) => void;
  onAddCustomUpload: (item: CustomFabricUpload) => void;
  onApplyFabricToStudio: (fabric: FabricItem, customColorHex?: string) => void;
  onNotify: (msg: string) => void;
}> = ({
  selectedFabricId,
  favoriteIds,
  customUploads,
  onToggleFavorite,
  onAddCustomUpload,
  onApplyFabricToStudio,
  onNotify,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [tintHex, setTintHex] = useState<string>('#4c1d95');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredFabrics = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return FABRIC_LIBRARY_ITEMS.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (showFavoritesOnly && !favoriteIds.includes(item.id)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.nameHi.toLowerCase().includes(q) ||
        item.bestFor.toLowerCase().includes(q) ||
        item.drape.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, favoriteIds, searchTerm, showFavoritesOnly]);

  const handleUploadFabric = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a PNG, JPG, or WebP fabric swatch photo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      onAddCustomUpload({
        id: `cfab_${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        dataUrl: result,
        gsmNote: 'User-uploaded textile swatch (original/licensed only)',
      });
      onNotify(`Added custom fabric swatch "${file.name}".`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Cotton, Silk, Denim, Velvet, GSM..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter fabric category"
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            <option value="All">All Fabrics (13)</option>
            <option value="Natural">Natural</option>
            <option value="Luxury & Evening">Luxury &amp; Evening</option>
            <option value="Structured">Structured</option>
            <option value="Sheer & Festive">Sheer &amp; Festive</option>
            <option value="Technical">Technical</option>
          </select>

          <button
            type="button"
            onClick={() => setShowFavoritesOnly((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
              showFavoritesOnly
                ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            <span>Favorites ({favoriteIds.length})</span>
          </button>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Dye Tint</span>
            <input
              type="color"
              value={tintHex}
              onChange={(e) => setTintHex(e.target.value)}
              className="w-6 h-6 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
            />
          </label>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadFabric}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-violet-700 hover:bg-slate-800 dark:hover:bg-violet-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Swatch Photo</span>
          </button>
        </div>
      </div>

      {/* Custom Uploaded Fabrics */}
      {customUploads.length > 0 && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Your Uploaded Fabric Swatches ({customUploads.length})
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Saved locally in Stage 1 · Cloud Storage sync arrives in Stage 2
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {customUploads.map((cf) => (
              <div
                key={cf.id}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5"
              >
                <img
                  src={cf.dataUrl}
                  alt={cf.name}
                  className="w-full h-20 object-cover rounded border border-slate-200 dark:border-slate-800"
                />
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {cf.name}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 13 Built-In Fabrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredFabrics.map((fab) => {
          const isSelected = fab.id === selectedFabricId;
          const isFav = favoriteIds.includes(fab.id);
          return (
            <div
              key={fab.id}
              className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'border-violet-600 bg-violet-50/40 dark:bg-violet-950/20 dark:border-violet-500'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-12 h-12 rounded-lg border border-slate-300 dark:border-slate-700 shrink-0 relative overflow-hidden"
                      style={{ backgroundColor: fab.defaultHex }}
                    >
                      <div
                        className="absolute inset-0 opacity-30 mix-blend-multiply"
                        style={{ backgroundColor: tintHex }}
                      />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {fab.name} · <span className="font-normal text-slate-600 dark:text-slate-400">{fab.nameHi}</span>
                      </h4>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {fab.category} · {fab.gsmRange}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(fab.id)}
                    aria-label="Toggle favorite fabric"
                    className={`p-1.5 rounded-lg border transition-colors ${
                      isFav
                        ? 'border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <Heart className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                  <div>
                    <span className="font-semibold">Drape:</span> {fab.drape}
                  </div>
                  <div>
                    <span className="font-semibold">Best for:</span> {fab.bestFor}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold">Studio Note:</span> {fab.careNote}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onApplyFabricToStudio(fab)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Use Natural Shade</span>
                </button>
                <button
                  type="button"
                  onClick={() => onApplyFabricToStudio(fab, tintHex)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold"
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>Apply + Tint to 2D</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const FashionAcademyPanel: React.FC<{
  language: 'en' | 'hi';
  onChangeLanguage: (lang: 'en' | 'hi') => void;
  completedLessonIds: string[];
  onToggleLessonComplete: (id: string) => void;
  studentName: string;
  onNotify: (msg: string) => void;
}> = ({
  language,
  onChangeLanguage,
  completedLessonIds,
  onToggleLessonComplete,
  studentName,
  onNotify,
}) => {
  const [activeLevel, setActiveLevel] = useState<1 | 2 | 3>(1);
  const [selectedLessonId, setSelectedLessonId] = useState<string>(FASHION_ACADEMY_LESSONS[0].id);
  const [viewMode, setViewMode] = useState<'lessons' | 'quiz'>('lessons');
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);

  const levelLessons = useMemo(
    () => FASHION_ACADEMY_LESSONS.filter((l) => l.level === activeLevel),
    [activeLevel]
  );

  const activeLesson =
    FASHION_ACADEMY_LESSONS.find((l) => l.id === selectedLessonId) || levelLessons[0];

  const levelQuizzes = useMemo(
    () => FASHION_ACADEMY_QUIZZES.filter((q) => q.level === activeLevel),
    [activeLevel]
  );

  const totalProgressPct = Math.round(
    (completedLessonIds.length / FASHION_ACADEMY_LESSONS.length) * 100
  );

  const quizScore = levelQuizzes.reduce(
    (acc, q) => (quizAnswers[q.id] === q.correctIndex ? acc + 1 : acc),
    0
  );

  const handleDownloadCertificate = async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([842, 595]);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

    page.drawRectangle({
      x: 28,
      y: 28,
      width: 786,
      height: 539,
      borderColor: rgb(0.42, 0.16, 0.85),
      borderWidth: 3,
    });
    page.drawRectangle({
      x: 38,
      y: 38,
      width: 766,
      height: 519,
      borderColor: rgb(0.15, 0.17, 0.22),
      borderWidth: 1,
    });

    page.drawText('M2M FASHION STUDIO ACADEMY', {
      x: 225,
      y: 492,
      size: 22,
      font: fontBold,
      color: rgb(0.1, 0.11, 0.16),
    });
    page.drawText('CERTIFICATE OF TRAINING PROGRESS', {
      x: 245,
      y: 454,
      size: 16,
      font: fontBold,
      color: rgb(0.42, 0.16, 0.85),
    });
    page.drawText('This certifies that', {
      x: 365,
      y: 398,
      size: 13,
      font: fontReg,
      color: rgb(0.32, 0.35, 0.42),
    });
    page.drawText(studentName || 'M2M Fashion Designer', {
      x: 260,
      y: 356,
      size: 24,
      font: fontBold,
      color: rgb(0.08, 0.08, 0.12),
    });
    page.drawText(
      `has completed ${completedLessonIds.length} of ${FASHION_ACADEMY_LESSONS.length} structured modules (${totalProgressPct}%)`,
      {
        x: 210,
        y: 306,
        size: 13,
        font: fontReg,
        color: rgb(0.22, 0.25, 0.32),
      }
    );
    page.drawText(
      `Covering Silhouette Croquis, 2D Technical Flats, Fabric GSM Selection & Drafting Fundamentals.`,
      {
        x: 155,
        y: 278,
        size: 11,
        font: fontReg,
        color: rgb(0.35, 0.38, 0.45),
      }
    );
    page.drawText(`Issued: ${new Date().toLocaleDateString()} · Platform: M2M AI Fashion Studio`, {
      x: 235,
      y: 120,
      size: 11,
      font: fontReg,
      color: rgb(0.3, 0.33, 0.4),
    });

    const bytes = await pdf.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `m2m-fashion-academy-certificate.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Downloaded Fashion Academy PDF Certificate.');
  };

  return (
    <div className="space-y-5">
      {/* Header & Progress Bar */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <span>
              {language === 'hi'
                ? 'M2M फैशन अकादमी · संपूर्ण प्रशिक्षण केंद्र'
                : 'M2M Fashion Academy · Complete Learning Track'}
            </span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {completedLessonIds.length} / {FASHION_ACADEMY_LESSONS.length} Lessons Completed ({totalProgressPct}%)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${
                language === 'en'
                  ? 'bg-slate-900 dark:bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('hi')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${
                language === 'hi'
                  ? 'bg-slate-900 dark:bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              हिन्दी
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadCertificate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Award className="w-4 h-4" />
            <span>{language === 'hi' ? 'सर्टिफिकेट PDF डाउनलोड करें' : 'Download Certificate PDF'}</span>
          </button>
        </div>
      </div>

      {/* Level Switcher + Lessons / Quiz Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { lvl: 1, en: 'Level 1 · Beginner (5)', hi: 'स्तर 1 · शुरुआती (5)' },
              { lvl: 2, en: 'Level 2 · Intermediate (5)', hi: 'स्तर 2 · मध्यम (5)' },
              { lvl: 3, en: 'Level 3 · Professional (6)', hi: 'स्तर 3 · प्रोफेशनल (6)' },
            ] as const
          ).map((item) => (
            <button
              key={item.lvl}
              type="button"
              onClick={() => {
                setActiveLevel(item.lvl);
                const firstInLevel = FASHION_ACADEMY_LESSONS.find((l) => l.level === item.lvl);
                if (firstInLevel) setSelectedLessonId(firstInLevel.id);
                setQuizSubmitted(false);
              }}
              className={`px-3.5 py-2 rounded-lg border text-xs font-bold transition-colors ${
                activeLevel === item.lvl
                  ? 'border-slate-900 dark:border-violet-600 bg-slate-900 dark:bg-violet-600 text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
              }`}
            >
              {language === 'hi' ? item.hi : item.en}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('lessons')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
              viewMode === 'lessons'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {language === 'hi' ? 'पाठ और अभ्यास' : 'Lessons & Practice'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('quiz')}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-md text-xs font-semibold ${
              viewMode === 'quiz'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{language === 'hi' ? 'लेवल क्विज़' : 'Level Quiz'}</span>
          </button>
        </div>
      </div>

      {viewMode === 'lessons' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Curriculum Sidebar */}
          <div className="lg:col-span-4 space-y-2">
            {levelLessons.map((lesson, idx) => {
              const done = completedLessonIds.includes(lesson.id);
              const active = activeLesson?.id === lesson.id;
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => setSelectedLessonId(lesson.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? 'border-violet-600 bg-violet-50/60 dark:bg-violet-950/30 dark:border-violet-500'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Module {idx + 1} · {lesson.durationMin} min
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      {language === 'hi' ? lesson.titleHi : lesson.title}
                    </div>
                  </div>
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 mt-1 ${
                      done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Lesson Reader */}
          {activeLesson && (
            <div className="lg:col-span-8 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs font-semibold text-violet-700 dark:text-violet-400">
                    {language === 'hi' ? activeLesson.levelLabelHi : activeLesson.levelLabel} ·{' '}
                    {activeLesson.durationMin} min
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                    {language === 'hi' ? activeLesson.titleHi : activeLesson.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {language === 'hi' ? activeLesson.summaryHi : activeLesson.summary}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleLessonComplete(activeLesson.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    completedLessonIds.includes(activeLesson.id)
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {completedLessonIds.includes(activeLesson.id)
                      ? language === 'hi'
                        ? 'पूर्ण चिह्नित'
                        : 'Completed'
                      : language === 'hi'
                      ? 'पाठ पूर्ण करें'
                      : 'Mark Lesson Complete'}
                  </span>
                </button>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {language === 'hi' ? 'चरण-दर-चरण तकनीक' : 'Step-by-Step Guide'}
                </h4>
                <ol className="space-y-2.5">
                  {(language === 'hi' ? activeLesson.stepsHi : activeLesson.steps).map((step, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-sm text-slate-800 dark:text-slate-200"
                    >
                      <span className="w-6 h-6 rounded-md bg-slate-900 dark:bg-violet-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="p-4 rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/30">
                <div className="text-xs font-bold uppercase tracking-wider text-violet-800 dark:text-violet-300 mb-1">
                  {language === 'hi' ? 'प्रैक्टिकल प्रोजेक्ट टास्क' : 'Studio Practice Project'}
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200">
                  {language === 'hi' ? activeLesson.practiceTaskHi : activeLesson.practiceTask}
                </p>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {language === 'hi'
                ? `स्तर ${activeLevel} मूल्यांकन क्विज़`
                : `Level ${activeLevel} Assessment Quiz`}
            </h3>
            {quizSubmitted && (
              <span className="text-sm font-bold text-violet-700 dark:text-violet-400 font-mono tabular-nums">
                Score: {quizScore} / {levelQuizzes.length}
              </span>
            )}
          </div>

          <div className="space-y-4">
            {levelQuizzes.map((q, qIdx) => {
              const chosen = quizAnswers[q.id];
              const opts = language === 'hi' ? q.optionsHi : q.options;
              return (
                <div
                  key={q.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-3"
                >
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {qIdx + 1}. {language === 'hi' ? q.questionHi : q.question}
                  </div>
                  <div className="space-y-2">
                    {opts.map((opt, optIdx) => {
                      const isSelected = chosen === optIdx;
                      const isCorrect = optIdx === q.correctIndex;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => {
                            setQuizSubmitted(false);
                            setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                          }}
                          className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm transition-colors ${
                            quizSubmitted
                              ? isCorrect
                                ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold'
                                : isSelected
                                ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                              : isSelected
                              ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-900 dark:text-violet-200 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {quizSubmitted && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
                      {language === 'hi' ? q.explanationHi : q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setQuizSubmitted(true)}
            className="px-5 py-2.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold"
          >
            {language === 'hi' ? 'उत्तर जांचें' : 'Check Answers'}
          </button>
        </div>
      )}
    </div>
  );
};
