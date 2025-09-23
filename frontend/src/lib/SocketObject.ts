// This serves as a singleton socket for students
import { io, Socket } from 'socket.io-client'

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
