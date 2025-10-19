/**
 * Simplified Socket.IO client manager (like POC approach)
 * Removes WebsocketPayload wrapper complexity and uses direct socket.io-client
 */
import { io, Socket } from 'socket.io-client';

const BACKEND_URL = 'http://localhost:45231';

class SocketManager {
  private socket: Socket;
  private static instance: SocketManager;

  private constructor() {
    // Connect to FastAPI backend
    this.socket = io(BACKEND_URL, {
      path: "/socket.io",
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });

    this.setupBaseListeners();
  }

  static getInstance(): SocketManager {
    if (!SocketManager.instance) {
      SocketManager.instance = new SocketManager();
    }
    return SocketManager.instance;
  }

  private setupBaseListeners() {
    this.socket.on('connect', () => {
      console.log('✅ [Socket] Connected:', this.socket.id);
    });

    this.socket.on('disconnect', (reason) => {
      console.log('❌ [Socket] Disconnected:', reason);
    });

    this.socket.on('connect_error', (error) => {
      console.error('🔥 [Socket] Connection error:', error);
    });
  }

  // === Student Methods ===

  /**
   * Send handshake (student joins with PIN and name)
   * Backend sends response as separate 'message' event with type='HANDSHAKE'
   */
  sendHandshake(pin: string, name: string): Promise<any> {
    return new Promise((resolve, reject) => {
      console.log('[Socket] Sending handshake...', { pin, name });
      
      const timeout = setTimeout(() => {
        cleanup();
        console.error('[Socket] Handshake timeout - no response after 5s');
        reject(new Error('timeout'));
      }, 5000);

      // Listen for response
      const responseHandler = (rawData: any) => {
        console.log('[Socket] Received message event (raw):', typeof rawData, rawData);
        
        try {
          // Parse if string (socket.io sometimes sends as string)
          const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
          console.log('[Socket] Parsed data:', data);
          console.log('[Socket] Message type:', data?.type, 'Is HANDSHAKE?', data?.type === 'HANDSHAKE');
          
          // Backend sends: {type: 'HANDSHAKE', body: '{success: true}'}
          if (data?.type === 'HANDSHAKE') {
            console.log('[Socket] Processing HANDSHAKE, body type:', typeof data.body, 'value:', data.body);
            const body = typeof data.body === 'string' ? JSON.parse(data.body) : data.body;
            console.log('[Socket] Handshake response body after parse:', body, 'success?', body?.success);
            
            if (body?.success) {
              cleanup();
              console.log('✅ [Socket] Handshake success - calling resolve');
              resolve(body);
            } else {
              cleanup();
              console.error('❌ [Socket] Handshake failed - body.success is falsy:', body.reason || body);
              reject(new Error(body?.reason || 'Handshake failed'));
            }
          } else {
            console.log('[Socket] Ignoring non-HANDSHAKE message:', data?.type);
          }
        } catch (err) {
          console.error('[Socket] Handshake parse error:', err, 'rawData:', rawData);
          cleanup();
          reject(err);
        }
      };

      const cleanup = () => {
        clearTimeout(timeout);
        this.socket.off('message', responseHandler);
      };

      // Register listener BEFORE sending
      this.socket.on('message', responseHandler);
      
      console.log('[Socket] Listener registered, emitting handshake...');

      // Send handshake request
      this.socket.emit('message', {
        type: 'HANDSHAKE',
        body: JSON.stringify({ pin, name })
      });
      
      console.log('[Socket] Handshake message emitted');
    });
  }

  /**
   * Submit answer (student submits answer to question)
   */
  submitAnswer(answerPayload: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Submit timeout'));
      }, 5000);

      // Send via PM_SUBM event directly (backend has dedicated handler)
      this.socket.emit('PM_SUBM', answerPayload, (response: any) => {
        clearTimeout(timeout);
        
        if (response && response.success) {
          console.log('✅ [Socket] Answer submitted:', response);
          resolve(response);
        } else {
          console.error('❌ [Socket] Submit failed:', response);
          // Don't reject - backend might not send acknowledgment yet
          resolve(response || { success: true });
        }
      });
    });
  }

  // === Generic Methods ===

  /**
   * Listen to events
   */
  on(event: string, callback: (data: any) => void) {
    this.socket.on(event, callback);
  }

  /**
   * Remove listener
   */
  off(event: string, callback?: (data: any) => void) {
    if (callback) {
      this.socket.off(event, callback);
    } else {
      this.socket.off(event);
    }
  }

  /**
   * Emit event with optional acknowledgment
   */
  emit(event: string, data?: any, callback?: (response: any) => void) {
    if (callback) {
      this.socket.emit(event, data, callback);
    } else {
      this.socket.emit(event, data);
    }
  }

  /**
   * Check connection status
   */
  isConnected(): boolean {
    return this.socket.connected;
  }

  /**
   * Get socket ID
   */
  getSocketId(): string | undefined {
    return this.socket.id;
  }

  /**
   * Disconnect socket
   */
  disconnect() {
    this.socket.disconnect();
  }

  /**
   * Reconnect socket
   */
  reconnect() {
    this.socket.connect();
  }
}

// Export singleton instance
export const socket = SocketManager.getInstance();
