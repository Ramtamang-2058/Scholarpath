import { useEffect, useState, type CSSProperties } from 'react';
import { api } from '../api/client';
import type { Figure } from '../lib/types';

export default function FigureImage({
  projectId,
  figure,
  className,
  style,
  maxHeight = 360,
  placeholderLabel = 'No image uploaded yet',
}: {
  projectId: number;
  figure: Figure;
  className?: string;
  style?: CSSProperties;
  maxHeight?: number;
  placeholderLabel?: string;
}) {
  const hasImage = Boolean(figure.has_image || figure.image_url || figure.data_json?.image_filename);
  const versionTag = figure.data_json?.image_updated_at ?? '';
  const imageKey = `${projectId}:${figure.id}:${versionTag}`;
  const [result, setResult] = useState<{ key: string; blobUrl: string; error: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    if (!hasImage) {
      return () => {
        active = false;
      };
    }

    api
      .fetchFigureImageBlobUrl(projectId, figure.id, versionTag)
      .then((url) => {
        if (active) {
          setResult({ key: imageKey, blobUrl: url, error: false });
        }
      })
      .catch(() => {
        if (active) {
          setResult({ key: imageKey, blobUrl: '', error: true });
        }
      });

    return () => {
      active = false;
    };
  }, [projectId, figure.id, hasImage, versionTag, imageKey]);

  const currentResult = result?.key === imageKey ? result : null;
  const blobUrl = currentResult?.blobUrl || '';
  const error = Boolean(currentResult?.error);

  if (!hasImage || error || !blobUrl) {
    return (
      <div
        className={className}
        style={{
          border: '1px dashed var(--line)',
          borderRadius: 8,
          background: 'var(--surface-subtle)',
          color: 'var(--mute)',
          padding: '18px 14px',
          textAlign: 'center',
          fontSize: 13,
          ...style,
        }}
      >
        {hasImage && !error ? 'Loading image…' : error ? 'Image unavailable' : placeholderLabel}
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={figure.caption || figure.data_json?.image_filename || 'Figure'}
      className={className}
      style={{
        display: 'block',
        maxWidth: '100%',
        maxHeight,
        width: 'auto',
        height: 'auto',
        margin: '0 auto',
        borderRadius: 6,
        border: '1px solid var(--line)',
        background: 'var(--surface)',
        ...style,
      }}
    />
  );
}
