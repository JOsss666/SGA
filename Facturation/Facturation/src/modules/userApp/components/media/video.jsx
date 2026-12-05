import './video.css';
import { MoreOptions } from '../MoreOptions';
import { TutorialPlayer } from './tutorialPlayer';

export function Video({ video, onOpen, onShare }) {
    const options = [
        { text: 'Copiar enlace', icon: <i className="fa-solid fa-share" aria-hidden="true" />, action: () => onShare(video) },
    ];

    return (
        <article className="video">
            <div className="videoThumbnail">
                <TutorialPlayer video={video} onOpen={onOpen} placeholderClass="videoPlaceholder" />
                {video.format === 'document' && <span className="videoDuration">{video.duration}</span>}
            </div>
            <div className="videoDetails">
                <span className="videoAvatar" aria-hidden="true">{video.creator}</span>
                <div className="videoCopy">
                    <h3 title={video.description}>{video.title}</h3>
                    <p className="videoChannel">{video.channel}</p>
                    <p>{video.modified}</p>
                </div>
                <MoreOptions options={options} />
            </div>
        </article>
    );
}
