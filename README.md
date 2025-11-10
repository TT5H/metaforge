# Word Document Metadata Editor - Web Application

A modern web-based application for editing metadata properties of Microsoft Word (.docx) documents. Deployable on Heroku with automatic file cleanup.

## Features

- 🌐 **Web-based**: Access from any device with a browser
- 📄 **Full Metadata Editing**: Edit all core, application, and custom properties
- ⏱️ **Edit Editing Time**: Modify total editing time and other statistics
- 🔒 **Secure**: Files are automatically deleted after download
- 🎨 **Modern UI**: Beautiful, responsive interface
- ☁️ **Heroku Ready**: Easy deployment to Heroku

## Deployment to Heroku

### Prerequisites

1. Heroku account (free tier works)
2. Heroku CLI installed
3. Git installed

### Steps

1. **Login to Heroku:**
```bash
heroku login
```

2. **Create a new Heroku app:**
```bash
heroku create your-app-name
```

3. **Set a secret key (important for production):**
```bash
heroku config:set SECRET_KEY=your-random-secret-key-here
```

4. **Deploy:**
```bash
git init
git add .
git commit -m "Initial commit"
git push heroku main
```

5. **Open your app:**
```bash
heroku open
```

## Local Development

1. **Install dependencies:**
```bash
pip install -r requirements.txt
```

2. **Set environment variables:**
```bash
export SECRET_KEY=your-secret-key
export PORT=5000
```

3. **Run the application:**
```bash
python app.py
```

4. **Open in browser:**
```
http://localhost:5000
```

## How It Works

1. **Upload**: User uploads a .docx file
2. **Extract**: Application reads metadata from the document
3. **Edit**: User modifies metadata fields in the web interface
4. **Save**: Changes are written back to the document
5. **Download**: User downloads the modified document
6. **Cleanup**: File is automatically deleted from server after download

## File Cleanup

- Files are automatically deleted after download
- Background cleanup task removes files older than 1 hour
- No files are permanently stored on the server

## Security Notes

- Set a strong `SECRET_KEY` in production
- Files are stored temporarily and automatically cleaned up
- Maximum file size: 16MB (configurable)

## API Endpoints

- `GET /` - Main page
- `POST /upload` - Upload .docx file
- `POST /save` - Save metadata changes
- `GET /download/<session_id>` - Download processed file

## Technologies

- **Backend**: Flask (Python)
- **Frontend**: HTML5, CSS3, JavaScript
- **Deployment**: Heroku, Gunicorn

## License

Free to use and modify.
