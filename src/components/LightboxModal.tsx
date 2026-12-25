import React from 'react';
import { Download, X } from 'lucide-react';

export function LightboxModal({
  media,
  onClose,
}: {
  media: { url: string; mime: string; name: string };
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div className="flex items-center justify-between gap-4 pb-3" onClick={(e) => e.stopPropagation()}>
        <span className="text-sm text-white/90 truncate">{media.name}</span>
        <div className="flex items-center gap-2">
          <a
            href={`${media.url}&download=1`}
            target="_blank"
            rel="noreferrer"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
            aria-label="Download"
          >
            <Download className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>
      <div className="flex-1 flex items-center justify-center min-h-0" onClick={(e) => e.stopPropagation()}>
        {media.mime.startsWith('video/') ? (
          <video src={media.url} controls autoPlay className="max-w-full max-h-full rounded-xl" />
        ) : (
          <img src={media.url} alt={media.name} className="max-w-full max-h-full object-contain rounded-xl" />
        )}
      </div>
    </div>
  );
}
