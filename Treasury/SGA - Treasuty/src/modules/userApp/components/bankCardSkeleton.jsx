import "./bankCardSkeleton.css";

// Reutiliza la clase bankCard para conservar el mismo tamaño que la tarjeta real.
export function BankCardSkeleton() {
    return (
        <div className="bankCard bankCardSkeleton" aria-hidden="true">
            <div className="bankCardSkeletonRow">
                <span className="bankCardSkeletonBlock bankCardSkeletonLabel" />
                <span className="bankCardSkeletonBlock bankCardSkeletonBell" />
            </div>

            <span className="bankCardSkeletonBlock bankCardSkeletonTitle" />
            <span className="bankCardSkeletonBlock bankCardSkeletonText" />

            <div className="bankCardSkeletonRow bankCardSkeletonActions">
                <span className="bankCardSkeletonBlock bankCardSkeletonFavorite" />
                <span className="bankCardSkeletonBlock bankCardSkeletonDetails" />
                <span className="bankCardSkeletonBlock bankCardSkeletonGear" />
            </div>
        </div>
    );
}
