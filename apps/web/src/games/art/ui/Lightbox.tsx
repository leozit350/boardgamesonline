import { useEffect } from "preact/hooks";
import { PAINTINGS, paintingSrc } from "../paintings";
import { money } from "./fmt";

/** Small framed image of a painting. */
export function Pic({ id, thumb = true, class: cls = "", eager = false }: { id: number; thumb?: boolean; class?: string; eager?: boolean }) {
  const p = PAINTINGS[id];
  if (!p) return null;
  return <img class={`art-pic ${cls}`} src={paintingSrc(id, thumb)} alt={`${p.title}, ${p.artist}`} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} style={{ aspectRatio: String(p.aspect) }} />;
}

/** Museum wall text: title, artist (life dates), date, museum. */
export function WallLabel({ id, compact = false, link = false }: { id: number; compact?: boolean; link?: boolean }) {
  const p = PAINTINGS[id];
  if (!p) return null;
  return (
    <div class={`art-label${compact ? " compact" : ""}`}>
      <span class="wl-artist">{p.artist}{!compact && <span class="wl-lived"> ({p.lived})</span>}</span>
      <span class="wl-title"><i>{p.title}</i>, {p.date}</span>
      {!compact && <span class="wl-museum">{link ? <a href={p.url} target="_blank" rel="noopener noreferrer">{p.museum}</a> : p.museum}</span>}
    </div>
  );
}

export interface LightboxInfo { id: number; owner?: string; value?: number | null; note?: string }

export function Lightbox({ info, onClose }: { info: LightboxInfo; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const p = PAINTINGS[info.id];
  if (!p) return null;
  return (
    <div class="art-lightbox" role="dialog" aria-modal="true" aria-label={p.title} onClick={onClose} data-testid="lightbox">
      <figure onClick={(e) => e.stopPropagation()}>
        <img src={paintingSrc(info.id)} alt={`${p.title}, ${p.artist}`} style={{ aspectRatio: String(p.aspect) }} />
        <figcaption>
          <WallLabel id={info.id} link />
          {(info.owner || info.value !== undefined || info.note) && (
            <p class="lb-game">
              {info.owner && <span>In {info.owner} collection. </span>}
              {info.value !== undefined && <span>Value: <b>{info.value === null ? "unknown to you" : info.value === 0 ? "forgery ($0)" : money(info.value)}</b>. </span>}
              {info.note && <span>{info.note}</span>}
            </p>
          )}
          <p class="lb-credit">Public domain image, {p.museum} open access (CC0). <a href={p.url} target="_blank" rel="noopener noreferrer">View at the museum</a></p>
          <button class="btn" onClick={onClose} autoFocus>Close</button>
        </figcaption>
      </figure>
    </div>
  );
}
