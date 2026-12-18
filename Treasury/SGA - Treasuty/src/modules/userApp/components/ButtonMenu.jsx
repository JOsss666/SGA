
import './ButtonMenu.css'

export function ButtonMenu({children,title,noRotate,onClick,disabled}){
    return(
        <div
            onClick={disabled? undefined:onClick}
            title={title}
            aria-disabled={disabled || undefined}
            className={`ButtonMenu ${noRotate? '':'rotateIcon'} ${disabled? 'buttonMenuDisabled':''}`}
        >
            {children}
        </div>
    )
}