#!/usr/bin/env python3
"""
Simple HTTP server with CSV upload endpoint for saving tracking data to /data directory
"""

import http.server
import socketserver
import json
import os
from urllib.parse import parse_qs, urlparse
from datetime import datetime

PORT = 8080
DATA_DIR = "data"

# Ensure data directory exists
os.makedirs(DATA_DIR, exist_ok=True)

class TrackingServerHandler(http.server.SimpleHTTPRequestHandler):
    
    def do_POST(self):
        """Handle POST requests for saving CSV data"""
        
        if self.path == "/save-csv":
            try:
                # Read the request body
                content_length = int(self.headers['Content-Length'])
                post_data = self.rfile.read(content_length)
                
                # Parse JSON data
                data = json.loads(post_data.decode('utf-8'))
                csv_content = data.get('csv', '')
                filename = data.get('filename', f'tracking_{datetime.now().strftime("%Y%m%d_%H%M%S")}.csv')
                
                # Ensure filename ends with .csv
                if not filename.endswith('.csv'):
                    filename += '.csv'
                
                # Save to data directory
                filepath = os.path.join(DATA_DIR, filename)
                with open(filepath, 'w', encoding='utf-8') as f:
                    f.write(csv_content)
                
                # Send success response
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                
                response = {
                    'success': True,
                    'filename': filename,
                    'path': filepath,
                    'message': f'CSV saved successfully to {filepath}'
                }
                self.wfile.write(json.dumps(response).encode())
                
                print(f"✓ Saved CSV: {filepath}")
                
            except Exception as e:
                # Send error response
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                
                response = {
                    'success': False,
                    'error': str(e)
                }
                self.wfile.write(json.dumps(response).encode())
                
                print(f"✗ Error saving CSV: {e}")
        
        else:
            # Handle other POST requests normally
            super().do_POST()
    
    def do_OPTIONS(self):
        """Handle OPTIONS requests for CORS"""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
    
    def end_headers(self):
        """Add CORS headers to all responses"""
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

if __name__ == "__main__":
    with socketserver.TCPServer(("", PORT), TrackingServerHandler) as httpd:
        print(f"═══════════════════════════════════════════════════")
        print(f"  Data Story Engagement Tracking Server")
        print(f"═══════════════════════════════════════════════════")
        print(f"  Server running at: http://localhost:{PORT}")
        print(f"  CSV files saved to: ./{DATA_DIR}/")
        print(f"  Press Ctrl+C to stop the server")
        print(f"═══════════════════════════════════════════════════")
        
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n\n✓ Server stopped")