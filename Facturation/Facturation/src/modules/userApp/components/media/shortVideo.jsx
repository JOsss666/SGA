import './shortVideo.css';
import { MoreOptions } from '../MoreOptions';
import { TutorialPlayer } from './tutorialPlayer';

export function ShortVideo({ video, onOpen, onShare }) {
    const options = [
        { text: 'Copiar enlace', icon: <i className="fa-solid fa-share" aria-hidden="true" />, action: () => onShare(video) },
    ];

    return (
        <article className="shortVideo">
            <div className="shortVideoThumbnail">
                <TutorialPlayer video={video} onOpen={onOpen} placeholderClass="shortVideoPlaceholder" />
                <MoreOptions options={options} />
            </div>
            <div className="shortVideoDetails">
                <h3 title={video.description}>{video.title}</h3>
                <p>{video.modified}</p>
            </div>
        </article>
    );
}
