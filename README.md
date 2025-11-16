# MetaForge 🔨

A powerful, feature-rich web application for editing metadata properties of Microsoft Word (.docx) documents. Built with Flask and featuring a beautiful, responsive UI with dark mode support.

**MetaForge** - Forge perfect metadata for your documents.

[![Python](https://img.shields.io/badge/python-3.11+-blue.svg)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/flask-3.0.0-green.svg)](https://flask.palletsprojects.com/)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)](CHANGELOG.md)
[![GitHub](https://img.shields.io/badge/github-TT5H-black.svg)](https://github.com/TT5H)

## ✨ Features

### Core Functionality
- 📄 **Full Metadata Editing** - Edit all core, application, and custom properties
- ⏱️ **Edit Editing Time** - Modify total editing time and document statistics
- 🔄 **Import/Export** - Import metadata from JSON or export to JSON, CSV, or XML
- 💾 **Auto-Save Drafts** - Automatic draft saving with restore capability
- 🔍 **Search & Filter** - Quickly find metadata fields with real-time search

### Advanced Features
- 🔄 **Undo/Redo** - Full history support with keyboard shortcuts (Ctrl+Z, Ctrl+Y)
- 📋 **Bulk Operations** - Search & replace across multiple fields, fill empty fields
- 📊 **Change Preview** - See all changes before saving
- 📑 **Templates** - Save and load metadata templates
- 📈 **Statistics** - View metadata completion statistics
- 🎨 **Dark Mode** - Beautiful dark theme support
- ⌨️ **Keyboard Shortcuts** - Power user keyboard navigation

### Security & Performance
- 🔒 **Secure File Handling** - Magic number validation, filename sanitization
- ⚡ **Rate Limiting** - Protection against abuse
- 🧹 **Auto Cleanup** - Automatic file deletion after download and expiration
- 📝 **Session Management** - Secure session handling with expiration
- 🚀 **Performance Caching** - Metadata caching for faster processing
- ✅ **Field Validation** - Comprehensive validation rules for all metadata fields
- 🔗 **Field Dependencies** - Automatic field relationships and auto-fill
- 📦 **Response Compression** - Optimized response sizes

## 🚀 Quick Start

### Prerequisites
- Python 3.11 or higher
- pip (Python package manager)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/TT5H/metaforge.git
   cd metaforge
   ```

2. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

3. **Set environment variables** (optional)
   ```bash
   export SECRET_KEY=your-secret-key-here
   export PORT=5000
   ```

4. **Run the application**
   ```bash
   python app.py
   ```

5. **Open in browser**
   ```
   http://localhost:5000
   ```

## 📖 Usage

### Basic Workflow

1. **Upload Document** - Drag and drop or click to upload a .docx file
2. **Edit Metadata** - Modify any metadata fields in the intuitive interface
3. **Preview Changes** - Use the preview button to see all modifications
4. **Save** - Click save to apply changes to the document
5. **Download** - Download the modified document

### Keyboard Shortcuts

- `Ctrl+O` - Upload file
- `Ctrl+S` - Save changes
- `Ctrl+F` - Focus search
- `Ctrl+Z` - Undo
- `Ctrl+Y` - Redo
- `Esc` - Reset form / Close modals

### Bulk Operations

1. Click **"Bulk Ops"** button
2. Choose operation:
   - **Search & Replace**: Replace text across selected categories
   - **Fill Empty Fields**: Fill all empty fields of a type with a value
3. Configure options and execute

### Export Options

- **JSON Export** - Full metadata export for backup or sharing
- **CSV Export** - Spreadsheet-compatible format
- **XML Export** - Structured XML format

## 🛠️ API Endpoints

### Main Routes
- `GET /` - Main application page
- `GET /health` - Health check endpoint

### File Operations
- `POST /upload` - Upload .docx file (rate limited: 5/min)
- `POST /save` - Save metadata changes (rate limited: 10/min)
- `GET /download/<session_id>` - Download processed file

### Metadata Operations
- `POST /import` - Import metadata from JSON (rate limited: 10/min)
- `POST /draft` - Save draft metadata (rate limited: 20/min)
- `GET /draft/<session_id>` - Retrieve draft metadata

### Export Operations
- `GET /export/csv/<session_id>` - Export metadata as CSV
- `GET /export/xml/<session_id>` - Export metadata as XML

### Bulk Operations
- `POST /bulk` - Perform bulk operations (rate limited: 15/min)

## 🌐 Deployment

### Heroku Deployment

1. **Install Heroku CLI**
   ```bash
   # Download from: https://devcenter.heroku.com/articles/heroku-cli
   ```

2. **Login to Heroku**
   ```bash
   heroku login
   ```

3. **Create a new app**
   ```bash
   heroku create your-app-name
   ```

4. **Set secret key** (important!)
   ```bash
   heroku config:set SECRET_KEY=$(python -c "import secrets; print(secrets.token_hex(32))")
   ```

5. **Deploy**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git push heroku main
   ```

6. **Open your app**
   ```bash
   heroku open
   ```

**Or use the one-click deploy:**
[![Deploy](https://www.herokucdn.com/deploy/button.svg)](https://heroku.com/deploy?template=https://github.com/TT5H/metaforge)

### Other Platforms

The application can be deployed to any platform that supports Python/Flask:
- **Railway** - `railway up`
- **Render** - Connect GitHub repository
- **DigitalOcean App Platform** - Deploy from GitHub
- **AWS Elastic Beanstalk** - Use Python platform
- **Google Cloud Run** - Container deployment

## ⚙️ Configuration

### Environment Variables

- `SECRET_KEY` - Flask secret key (required for production)
- `PORT` - Server port (default: 5000)
- `MAX_CONTENT_LENGTH` - Maximum file size in bytes (default: 16MB)

### File Limits

- Maximum file size: 16MB (configurable in `app.py`)
- Session expiration: 1 hour
- File cleanup: Automatic after download + 1 hour
- Cache expiration: 5 minutes

## 🔒 Security Features

- **Magic Number Validation** - Validates .docx files using ZIP magic numbers
- **Filename Sanitization** - Prevents path traversal attacks
- **Rate Limiting** - Protects against abuse and DoS
- **Session Expiration** - Automatic cleanup of expired sessions
- **File Validation** - Ensures valid .docx structure before processing
- **Field Validation** - Comprehensive validation rules prevent invalid data

## 📁 Project Structure

```
metaforge/
├── app.py                 # Main Flask application
├── requirements.txt        # Python dependencies
├── runtime.txt            # Python version for Heroku
├── Procfile               # Heroku process file
├── .gitignore            # Git ignore rules
├── README.md             # This file
├── LICENSE               # MIT License
├── CONTRIBUTING.md       # Contribution guidelines
├── CHANGELOG.md          # Version history
├── SETUP.md              # Detailed setup guide
├── GITHUB_SETUP.md       # GitHub upload instructions
├── .github/
│   ├── workflows/        # GitHub Actions
│   ├── ISSUE_TEMPLATE/   # Issue templates
│   └── PULL_REQUEST_TEMPLATE.md
├── static/
│   ├── css/              # CSS files (if any)
│   └── js/
│       └── app.js        # Frontend JavaScript
└── templates/
    └── index.html        # Main HTML template
```

## 🧪 Testing

### Manual Testing

1. Upload a .docx file
2. Edit various metadata fields
3. Test undo/redo functionality
4. Try bulk operations
5. Export to different formats
6. Test auto-save and draft restoration
7. Test field validation rules
8. Test field dependencies (creator → lastModifiedBy)

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository: [https://github.com/TT5H/metaforge](https://github.com/TT5H/metaforge)
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

See [CONTRIBUTING.md](CONTRIBUTING.md) for detailed guidelines.

## 📝 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🙏 Acknowledgments

- Built with [Flask](https://flask.palletsprojects.com/)
- UI powered by [Tailwind CSS](https://tailwindcss.com/)
- Icons from [Font Awesome](https://fontawesome.com/)

## 📧 Support

For issues, questions, or contributions, please open an issue on [GitHub](https://github.com/TT5H/metaforge/issues).

**Author:** [@TT5H](https://github.com/TT5H)

## 🎯 Roadmap

- [x] Advanced metadata validation rules ✅
- [x] Performance optimizations (caching) ✅
- [x] Field dependencies and auto-fill ✅
- [x] Response compression ✅
- [ ] Batch processing for multiple files
- [ ] Field grouping and collapsible sections
- [ ] Mobile app support
- [ ] API documentation with Swagger

---

**MetaForge** - Forge perfect metadata for your documents.

Made with ❤️ for document metadata management
