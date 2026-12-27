// "Screenshot" side of Add position: choose, drop or paste one image, see it, then send it. Nothing leaves the browser before the button is pressed,
// and the notice about where it goes is on screen all along. Closing the dialog, or going back to Manual, aborts the request.
import { useEffect, useRef, useState } from 'react';
import { Pill } from '../../components/Pill';
import type { ScreenshotPosition } from '../../lib/apiTypes';
import { supabase } from '../../lib/supabase';
import { useCurrency } from './data/CurrencyContext';
import { Spin } from './MarketHint';
import { fileProblem, readScreenshot, SHOT_TYPES } from './screenshotMath';

const MAX_SIDE = 2400; // sharp enough for the small print of a phone screenshot
const token = async () => (await supabase?.auth.getSession())?.data.session?.access_token ?? null;

// A fresh JPEG of the picture, scaled down when it is large: a smaller upload, without the file's metadata (place, device).
const redraw = async (file: File): Promise<Blob | null> => {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#fff'; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
};

export const ScreenshotPanel = ({ onRead }: { onRead: (positions: ScreenshotPosition[]) => void }) => {
  const { hidden } = useCurrency();
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false); // a file is being dragged over the page
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const go = useRef<HTMLDivElement>(null);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  // the button that was pressed may be gone with its step: the main button of the new one takes the keyboard
  useEffect(() => { if (image) go.current?.querySelector<HTMLElement>(busy ? 'button' : '.pill-primary')?.focus(); }, [image, busy]);

  const take = (file: File | undefined, none: string) => {
    if (ctrl.current) return; // one at a time
    const wrong = file ? fileProblem(file) : none;
    setProblem(wrong);
    if (file && !wrong) setImage({ file, url: URL.createObjectURL(file) });
  };

  // on the whole page: a file dropped beside the box would otherwise replace the page
  useEffect(() => {
    const drag = (e: DragEvent) => { e.preventDefault(); setOver(true); };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files[0], 'Drop an image file.'); };
    const paste = (e: ClipboardEvent) => take(e.clipboardData?.files[0], 'There is no image in the clipboard.');
    document.addEventListener('dragover', drag);
    document.addEventListener('dragleave', leave);
    document.addEventListener('drop', drop);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('dragover', drag);
      document.removeEventListener('dragleave', leave);
      document.removeEventListener('drop', drop);
      document.removeEventListener('paste', paste);
    };
  }, []);

  const stop = () => {
    ctrl.current?.abort();
    ctrl.current = null;
    setBusy(false);
  };

  const send = async () => {
    if (!image || ctrl.current) return;
    const { signal } = (ctrl.current = new AbortController());
    setBusy(true);
    setProblem(null);
    const copy = await redraw(image.file).catch(() => null);
    if (signal.aborted) return;
    const result = copy ? await readScreenshot(copy, token, signal) : { ok: false as const, message: 'This image could not be opened. Try another one.' };
    if (signal.aborted) return;
    stop();
    if (result.ok) onRead(result.positions);
    else setProblem(result.message);
  };

  return (
    <div className="shot" aria-busy={busy}>
      <p className="shot-notice">
        <b>The screenshot is sent to Google Gemini, an AI, to be read</b>, with the amounts and anything else visible on it. Crop out names and account numbers first.
        ODYXS does not keep the image. The AI can misread, so you check everything before it is saved.
      </p>
      <input ref={input} type="file" accept={SHOT_TYPES.join(',')} aria-label="Screenshot" hidden
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) take(file, ''); }} />
      <div className="shot-drop" data-over={over || undefined}>
        {!image ? (
          <>
            <Pill onClick={() => input.current?.click()}>Choose a screenshot</Pill>
            <span className="shot-ways">or drop it here, or paste it with Ctrl+V or Cmd+V</span>
          </>
        ) : hidden ? <p>Image ready. The preview is off while your amounts are hidden.</p> : <img src={image.url} alt="The screenshot you chose" />}
      </div>
      {problem && <p className="dash-err" role="alert">{problem}</p>}
      <p className="dash-hint" role="status">{busy && <><Spin />Reading screenshot</>}</p>
      {image && (
        <div className="dash-actions" ref={go}>
          {busy ? <Pill onClick={stop}>Stop</Pill> : <Pill onClick={() => input.current?.click()}>Choose another</Pill>}
          <Pill variant="primary" onClick={() => void send()} disabled={busy}>Send to Gemini</Pill>
        </div>
      )}
    </div>
  );
};
