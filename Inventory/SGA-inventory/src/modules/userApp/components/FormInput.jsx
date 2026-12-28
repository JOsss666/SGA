import { useEffect, useRef } from 'react'
import './FormInput.css'
import { moneyFormat } from '../../../utils/functions';

export function FormInput({action,title,defaultValue,placeholder,children,type,disabled,textArea,value,moneyF,min,max,required,step,onSubmit,maxLength}){

    const inRef = useRef();
    const moneyFspan = useRef();

    useEffect(()=>{
        if(inRef.current && value !== undefined){
            inRef.current.value = value ?? '';
        }
    },[value])

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && onSubmit != undefined) {
            if (required && !inRef.current.value) return;
            onSubmit?.(inRef.current.value);
            inRef.current.value = ""
        }
    };

    return(
        <div className="FormInput">
            <label htmlFor="">{title}</label>
            <div className="inputContainer">
                {moneyF && (
                    <span onClick={()=>{
                        inRef.current.focus();
                    }} ref={moneyFspan} className='moneFHolder'>$ {moneyFormat(JSON.parse(inRef.current!= undefined? inRef.current.value != ""?inRef.current.value:0:0))}</span>
                )}
                {!textArea && (
                    <input maxLength={maxLength} required={required != undefined? required:true} step={step} min={min} max={max} ref={inRef} onChange={()=>{
                        if(action != null){
                            action(inRef.current.value)
                        }
                    }} disabled={disabled} onKeyDown={handleKeyDown} type={type} placeholder={placeholder}/>
                )}
                {textArea && (
                    <textarea maxLength={maxLength} onChange={()=>{
                        if(action != null){
                            action(inRef.current.value)
                        }
                    }} ref={inRef} placeholder={placeholder} disabled={disabled}></textarea>
                )}
                {children}
            </div>
        </div>
    )
}
