'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Info,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { ProductCard } from '@/components/ProductCard';
import { getProductById } from '@/lib/catalog';
import { Product } from '@/lib/types';

type StudioTab = 'analyzer' | 'studio';

const ASPECT_RATIOS = ['1:1', '3:4', '4:3', '2:3', '3:2', '9:16', '16:9', '21:9'];

export default function AiStudioPage() {
  const [activeTab, setActiveTab] = useState<StudioTab>('analyzer');

  // Analyzer State
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [analyzerModel, setAnalyzerModel] = useState<'gemini-4-neon' | 'gemini-4-hydrogen'>(
    'gemini-4-neon'
  );
  const [analyzerPrompt, setAnalyzerPrompt] = useState(
    'Identify key skincare or product details and recommend suitable Korean essentials for humid Colombo weather.'
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzerError, setAnalyzerError] = useState<string | null>(null);
  const [analysisText, setAnalysisText] = useState<string | null>(null);
  const [recommendedIds, setRecommendedIds] = useState<string[]>([]);

  // Studio Generator State
  const [genPrompt, setGenPrompt] = useState(
    'Flatlay arrangement of a minimalist Korean clinical moisturizer jar beside eucalyptus leaves on travertine stone'
  );
  const [aspectRatio, setAspectRatio] = useState('4:3');
  const [genModel, setGenModel] = useState<'gemini-nano-banana-2.1' | 'gemini-3-pro-image'>(
    'gemini-nano-banana-2.1'
  );
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);

  const recommendedProducts = useMemo<Product[]>(() => {
    return recommendedIds
      .map((id) => getProductById(id))
      .filter((p): p is Product => Boolean(p));
  }, [recommendedIds]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzerError(null);
    setMimeType(file.type || 'image/jpeg');

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setPreviewUrl(result);
      const commaIdx = result.indexOf(',');
      setImageBase64(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageBase64) {
      setAnalyzerError('Please upload a product label, skincare routine, or selfie photo first.');
      return;
    }
    setAnalyzerError(null);
    setAnalyzing(true);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          prompt: analyzerPrompt,
          model: analyzerModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAnalyzerError(data.error || 'Photo analysis could not be completed.');
        return;
      }
      setAnalysisText(data.analysis || '');
      setRecommendedIds(Array.isArray(data.recommendedProductIds) ? data.recommendedProductIds : []);
    } catch {
      setAnalyzerError('Network error reaching AI analyzer endpoint.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGenerateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenError(null);
    setGenerating(true);
    try {
      const res = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: genPrompt,
          aspectRatio,
          model: genModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGenError(data.error || 'Image generation could not be completed.');
        return;
      }
      setGeneratedImageUrl(data.imageDataUrl || null);
    } catch {
      setGenError('Network error reaching AI image studio endpoint.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="bg-[#f6fbf4] min-h-screen py-10 px-4 lg:px-8">
      <div className="max-w-[1440px] mx-auto space-y-8">
        {/* Header */}
        <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 sm:p-8 shadow-xs flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest bg-[#e8f5e9] text-[#1b5e20] px-3 py-1 rounded mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              <span>HI OPPA Smart Studio</span>
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-[#171c18]">
              AI Beauty Analyzer &amp; Creative Image Studio
            </h1>
            <p className="text-xs sm:text-sm text-[#4a554a] mt-2 max-w-2xl leading-relaxed">
              Analyze skincare packaging or routine photos with Gemini Vision to receive matched
              HI OPPA Korean essentials, or generate custom aspect-ratio botanical moodboards.
            </p>
          </div>

          <div className="bg-[#f0f5ee] p-1.5 rounded-xl border border-[#e2e8e2] flex gap-1.5 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('analyzer')}
              className={`px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors ${
                activeTab === 'analyzer'
                  ? 'bg-[#1b5e20] text-white shadow-xs'
                  : 'text-[#171c18] hover:bg-white'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>Photo Analyzer</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors ${
                activeTab === 'studio'
                  ? 'bg-[#1b5e20] text-white shadow-xs'
                  : 'text-[#171c18] hover:bg-white'
              }`}
            >
              <Wand2 className="w-4 h-4" />
              <span>Image Studio</span>
            </button>
          </div>
        </div>

        {/* Tab 1: Photo Analyzer */}
        {activeTab === 'analyzer' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleAnalyzeSubmit}
              className="lg:col-span-5 bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-5"
            >
              <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
                Upload Product or Skincare Photo
              </h2>

              <label className="block border-2 border-dashed border-[#a5d6a7] hover:border-[#1b5e20] rounded-xl p-6 text-center cursor-pointer bg-[#fafcfb] transition-colors">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="sr-only"
                />
                {previewUrl ? (
                  <div className="space-y-3">
                    <img
                      src={previewUrl}
                      alt="Uploaded photo preview"
                      className="max-h-56 mx-auto rounded-lg object-contain"
                    />
                    <span className="inline-block text-xs font-bold text-[#1b5e20] underline">
                      Click to replace image
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2 py-4">
                    <div className="w-12 h-12 rounded-full bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mx-auto">
                      <Upload className="w-6 h-6" />
                    </div>
                    <p className="text-xs font-bold text-[#171c18]">
                      Select or drop a JPG / PNG photo
                    </p>
                    <p className="text-[11px] text-[#717a6d]">
                      Korean product labels, ramen packs, or skincare routine shelfies
                    </p>
                  </div>
                )}
              </label>

              <div>
                <label
                  htmlFor="analyzer-model"
                  className="block text-xs font-bold text-[#171c18] mb-1.5"
                >
                  Gemini Analysis Model
                </label>
                <select
                  id="analyzer-model"
                  value={analyzerModel}
                  onChange={(e) =>
                    setAnalyzerModel(e.target.value as 'gemini-4-neon' | 'gemini-4-hydrogen')
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] bg-white text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
                >
                  <option value="gemini-4-neon">Gemini 4 Neon (Fast Default)</option>
                  <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Deep Reasoning)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="analyzer-prompt"
                  className="block text-xs font-bold text-[#171c18] mb-1.5"
                >
                  What should we check?
                </label>
                <textarea
                  id="analyzer-prompt"
                  rows={3}
                  value={analyzerPrompt}
                  onChange={(e) => setAnalyzerPrompt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-xs focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              {analyzerError && (
                <div className="bg-[#fff5f5] border border-[#f5c2c7] text-[#93000a] rounded-xl p-3.5 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{analyzerError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={analyzing}
                className="w-full py-3.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{analyzing ? 'Analyzing Photo...' : 'Analyze with Gemini AI'}</span>
              </button>
            </form>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs min-h-[300px]">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#e2e8e2] mb-4">
                  <h2 className="text-base font-extrabold text-[#171c18]">
                    Gemini Insights &amp; Humidity Routine Notes
                  </h2>
                  <span className="text-[10px] font-bold uppercase text-[#388e3c] bg-[#f0f5ee] px-2 py-0.5 rounded">
                    Informational Only
                  </span>
                </div>

                {analysisText ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1b5e20]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Analysis Complete</span>
                    </div>
                    <div className="text-sm text-[#171c18] whitespace-pre-wrap leading-relaxed bg-[#fafcfb] border border-[#e2e8e2] rounded-xl p-4">
                      {analysisText}
                    </div>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-[#717a6d] space-y-2">
                    <Sparkles className="w-8 h-8 text-[#a5d6a7] mx-auto" />
                    <p>
                      Upload an image on the left and run analysis to see tailored Korean product
                      observations here.
                    </p>
                  </div>
                )}
              </div>

              {recommendedProducts.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-base font-extrabold text-[#171c18]">
                    Matched HI OPPA Essentials
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {recommendedProducts.map((prod) => (
                      <ProductCard key={prod.id} product={prod} variant="compact" />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Creative Aspect-Ratio Studio */}
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleGenerateSubmit}
              className="lg:col-span-5 bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-5"
            >
              <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
                Botanical Aspect-Ratio Generator
              </h2>

              <div className="bg-[#f0f5ee] border border-[#e2e8e2] rounded-xl p-3 text-[11px] text-[#4a554a] flex items-start gap-2">
                <Info className="w-4 h-4 text-[#388e3c] shrink-0 mt-0.5" />
                <span>
                  Generate custom editorial moodboards in any aspect ratio. Paid image models require
                  a billing-enabled GEMINI_API_KEY in Settings &gt; Secrets.
                </span>
              </div>

              <div>
                <label
                  htmlFor="studio-prompt"
                  className="block text-xs font-bold text-[#171c18] mb-1.5"
                >
                  Creative Scene Prompt *
                </label>
                <textarea
                  id="studio-prompt"
                  rows={4}
                  required
                  value={genPrompt}
                  onChange={(e) => setGenPrompt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-xs focus:outline-none focus:border-[#1b5e20]"
                />
              </div>

              <div>
                <span className="block text-xs font-bold text-[#171c18] mb-2">
                  Aspect Ratio
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {ASPECT_RATIOS.map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`py-2 rounded-lg text-xs font-bold border transition-colors ${
                        aspectRatio === ratio
                          ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                          : 'bg-[#fafcfb] text-[#171c18] border-[#e2e8e2] hover:border-[#1b5e20]'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="studio-model"
                  className="block text-xs font-bold text-[#171c18] mb-1.5"
                >
                  Image Model
                </label>
                <select
                  id="studio-model"
                  value={genModel}
                  onChange={(e) =>
                    setGenModel(
                      e.target.value as 'gemini-nano-banana-2.1' | 'gemini-3-pro-image'
                    )
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] bg-white text-xs font-semibold focus:outline-none focus:border-[#1b5e20]"
                >
                  <option value="gemini-nano-banana-2.1">Gemini Nano Banana 2.1</option>
                  <option value="gemini-3-pro-image">Gemini 3 Pro Image</option>
                </select>
              </div>

              {genError && (
                <div className="bg-[#fff5f5] border border-[#f5c2c7] text-[#93000a] rounded-xl p-3.5 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{genError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={generating}
                className="w-full py-3.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white font-bold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wand2 className="w-4 h-4" />
                )}
                <span>{generating ? 'Generating Visual...' : `Generate (${aspectRatio})`}</span>
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs min-h-[420px] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-[#e2e8e2] mb-5">
                <h2 className="text-base font-extrabold text-[#171c18]">Studio Canvas Preview</h2>
                {generatedImageUrl && (
                  <a
                    href={generatedImageUrl}
                    download={`hi-oppa-studio-${aspectRatio.replace(':', 'x')}.png`}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1b5e20] hover:underline"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PNG</span>
                  </a>
                )}
              </div>

              {generatedImageUrl ? (
                <div className="flex-1 flex items-center justify-center bg-[#f5f7f5] rounded-xl p-4 border border-[#e2e8e2]">
                  <img
                    src={generatedImageUrl}
                    alt="Generated botanical moodboard"
                    className="max-h-[500px] max-w-full rounded-lg object-contain shadow-sm"
                  />
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-[#717a6d] py-16">
                  <ImageIcon className="w-10 h-10 text-[#a5d6a7] mb-3" />
                  <p>
                    Choose an aspect ratio and enter a creative prompt to render an editorial studio
                    asset.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
