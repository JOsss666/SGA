import { useAlert } from '../../../../context/context';
import { MediaPreview } from '../../containers/Preview/mediaPreview';
import './tutorialPlayer.css';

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
                {video.thumbnail
                    ? <img src={video.thumbnail} alt="" loading="lazy" />
                    : <i className={`${placeholderClass} fa-solid fa-up-right-from-square`} aria-hidden="true" />}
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
            {video.thumbnail
                ? <img src={video.thumbnail} alt="" loading="lazy" />
                : <i className={`${placeholderClass} fa-solid fa-circle-play`} aria-hidden="true" />}
            <span className="tutorialPlayerPlay" aria-hidden="true"><i className="fa-solid fa-play" /></span>
        </button>
    );
}
