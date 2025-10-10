/**
 * Displayed by the StudentGamePage when the PM_QN payload type is received.
 * Simply displays the given question and a visual timer.
 * 
 * (This means that the server doesn't keep track of a centralised time and only when it's time to switch
 * pages does this component stop being rendered)
 */


export default function(props:{
    Question:string,
    DisplayTime:number,
}){

    return (
        <div>
            <div>
                Question : {props.Question}
            </div>
            <div>
                Time : {props.DisplayTime}
            </div>
        </div>
    )
}