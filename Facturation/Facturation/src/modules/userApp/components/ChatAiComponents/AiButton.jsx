import { useState } from 'react'
import'./AiButton.css'
import { useAiAssistant } from '../../../../context/context';

export function AiButton({sugerence,attached,text}){
    const [loading,setLoading] = useState(false);
    const {sendPrompt} = useAiAssistant();
    const [visibleSugerences,setVisibleSugerences] = useState(false);

    const procesPromt = async(element)=>{
        setLoading(true)
        let res = await sendPrompt(`${element.text} ${element.context}`,attached)
        setLoading(false)
    }

    return(
        <div className="AiButton">
            <button disabled={loading} title='Preguntar a la IA' aria-label='Preguntar a la IA' onClick={()=>{setVisibleSugerences(!visibleSugerences)}}>
                <img src="https://cdnmain.sga360.co/Branding/AI%20Aisstant%20v2.png" alt="" />
            </button>
            {visibleSugerences && (
                <ul className="sugerencesList">
                    {sugerence != undefined && sugerence.map((element,index)=>(
                        <li style={{animationDelay:`.${index}s`}} onClick={()=>{
                            setVisibleSugerences(false)
                            procesPromt(element);
                        }} key={index}>{element.text}</li>
                    ))}
                </ul>
            )}
        </div>
    )
}