/**
 * This is the main page a student will see when the game begins in Death By Project Management.
 */

import { getSocketObject } from "@/lib/SocketObject";
import type { WebsocketPayload } from "@/lib/WebsocketPayload";
import { useEffect, useRef, useState } from "react";

import StudentQuestionPage from "./StudentQuestionPage";

interface DeathByPMData {
    Question?:string
    TimeLimit?:number
}

export default function(){
    var pageData = useRef<DeathByPMData>({});
    var [pageToShow, setPageToShow] = useState<string>("COUNTDOWN");

    useEffect(() => {
        const socket = getSocketObject();

        function onSocketMessage(payload:WebsocketPayload){
            switch (payload.type){
                case "PM_QN":{
                    // Decode the payload body
                    const body = JSON.parse(payload.body || '{}')
                    // Assuming this doesn't raise an exception
                    pageData.current = {
                        Question: body.qn,      // As defined in the Round.py of the DeathByPM package
                        TimeLimit: body.time,
                    }

                    setPageToShow("QN");
                    break;
                }
                case "PM_SUBM":{
                    // Decode the payload body and adjust the pageData as needed
                    const body = JSON.parse(payload.body || '{}')
                    // Assuming this doesn't raise an exception
                    pageData.current = {}
                    setPageToShow("SUBM");
                    break;
                }
            }
        }
        socket.on("message", onSocketMessage);

        return () => {
            socket.off("message", onSocketMessage);
        };
    }, [])

    var toShow:React.ReactNode;

    switch(pageToShow){
        case "COUNTDOWN":{  // Initial state of the game page
            toShow = (
                <div>
                    Game starting in 5 seconds!
                </div>
            );
            break;
        }
        case "QN":{
            // Safety checks
            if (pageData.current.Question === undefined){
                throw new Error("Missing Question field in page data")
            }

            if (pageData.current.TimeLimit === undefined){
                throw new Error("Missing TimeLimit field in page data")
            }

            toShow = (<StudentQuestionPage
                Question = {pageData.current.Question}
                DisplayTime= {pageData.current.TimeLimit}
            />);
            
            break;
        };

        case "SUBM":{
            // Display the submission page with the appropriate props

            break;
        }
    }

    
    // The div is meant to be the whole screen, modify as needed for the design. 
    // The intent is just to keep this component as the top-level component analagous to the App component
    return (
    <div className = "min-h-screen flex items-center justify-center"> 
        {/* Headers for the game page here */}
        {toShow}
        {/* Footers for the game page here */}
    </div>
    )


}