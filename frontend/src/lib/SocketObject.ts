// This serves as a singleton socket for students
import { io, Socket } from 'socket.io-client'
import { WebsocketPayload } from './WebsocketPayload'

let private_socket: SocketObject | undefined = undefined

export class SocketObject {
    public socket: Socket
    private closed: boolean
    
    constructor(){
        this.socket = io('http://localhost:45231', {transports: ['websocket'], autoConnect: true})
        this.closed = false;
    }

    IsClosed(): boolean{
        return this.closed;
    }

    Close(){
        this.socket.close()
    }

    /**
     * binds the given listener to the websocket. This wraps over the existing Websocket.on
     * function by decoding the raw data into a WebsocketPayload before passing it into the
     * given listener.
     * @param messageType The message type passed into the websocket
     * @param listener The listener that's called when the websocket receives data
     */
    on(messageType:string, listener: (payload: WebsocketPayload) => void){
        this.socket.on(messageType, (rawData) => {
            var decodedPayload = WebsocketPayload.Parse(rawData);
            listener(decodedPayload);
        })
    }


    public off(messageType:string, listener: (payload: WebsocketPayload) => void){
        this.socket.off(messageType, listener);
    }

    /**
     * Sends the given websocket payload over the client. This handles encoding the payload
     * @param payload The data to transmit
     */
    public send(payload:WebsocketPayload){
        this.socket.emit("message", payload.encode());  // I have no idea how method overloading works 
                                                        // but adding a method to overload to specify the message type
    }
}

export function getSocketObject(): SocketObject {
    if (private_socket === undefined){
        private_socket = new SocketObject();
    }

    return private_socket;
    // if (socket && socket.connected) return socket
    // if (socket && !socket.connected) {
    //     socket.connect()
    //     return socket
    // }
    // socket = io('http://localhost:45231', {transports: ['websocket'], autoConnect: true})
    // return socket
}

// export function closeStudentSocket() {
//     if (socket) {
//         socket.close()
//         socket = null
//     }
// }
