import './ChatAiOption.css';
import './chatAiOptionSkeleton.css';

export function ChatAiOptionSkeleton({ label, count = 3 }) {
    return (
        <div className="chatAiOptionSkeleton" role="status">
            <span className="chatAiOptionSkeletonLabel">{label}</span>
            {Array.from({ length: count }, (_, index) => (
                <div className="ChatAiOption" key={index} aria-hidden="true">
                    <span className="chatAiOptionSkeletonShape chatAiOptionSkeletonIcon"/>
                    <span className="chatAiOptionSkeletonShape chatAiOptionSkeletonText"/>
                </div>
            ))}
        </div>
    );
}
