import { useState } from 'react';
import { useAlert } from '../../../../context/context';
import { MediaPreview } from '../../containers/Preview/mediaPreview';
import './tutorialPlayer.css';

const videoFile = /\.(mp4|m4v|mov|webm|ogv)$/i;

function isVideoFile(url) {
    try {
        return videoFile.test(new URL(url).pathname);
    } catch {
        return false;
    }
}

// La imagen cargada en el tutorial tiene prioridad. Sin ella, se muestra un cuadro
// del propio video; si tampoco se puede, queda el ícono.
function TutorialThumbnail({ video, placeholderClass, icon }) {
    const [failedUrl, setFailedUrl] = useState('');

    if (video.thumbnail) return <img src={video.thumbnail} alt="" loading="lazy" />;

    if (isVideoFile(video.url) && failedUrl !== video.url) {
        return (
            <video
                // El fragmento #t evita el primer cuadro, que suele estar vacío.
                src={`${video.url}#t=1`}
                preload="metadata"
                muted
                playsInline
                tabIndex={-1}
                aria-hidden="true"
                onError={() => setFailedUrl(video.url)}
            />
        );
    }

    return <i className={`${placeholderClass} fa-solid ${icon}`} aria-hidden="true" />;
}

// La miniatura de ambas tarjetas abre el visor multimedia compartido.
export function TutorialPlayer({ video, onOpen, placeholderClass }) {
    const { popInAlert } = useAlert();

    const openPreview = () => {
        onOpen?.(video);
        popInAlert(<MediaPreview media={video} />);
    };

    if (video.format === 'document') {
        return (
            <a
                className="tutorialPlayer"
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Abrir ${video.title} en otra pestaña`}
                onClick={() => onOpen(video)}
            >
                <TutorialThumbnail video={video} placeholderClass={placeholderClass} icon="fa-up-right-from-square" />
            </a>
        );
    }

    return (
        <button
            className="tutorialPlayer"
            type="button"
            aria-label={`Reproducir ${video.title}`}
            onClick={openPreview}
        >
            <TutorialThumbnail video={video} placeholderClass={placeholderClass} icon="fa-circle-play" />
            <span className="tutorialPlayerPlay" aria-hidden="true"><i className="fa-solid fa-play" /></span>
        </button>
    );
}
