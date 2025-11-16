# MetaForge Setup Guide

Quick setup instructions for MetaForge.

## Local Development Setup

### 1. Clone Repository
```bash
git clone https://github.com/TT5H/metaforge.git
cd metaforge
```

### 2. Create Virtual Environment (Recommended)
```bash
python -m venv venv

# On Windows:
venv\Scripts\activate

# On macOS/Linux:
source venv/bin/activate
```

### 3. Install Dependencies
```bash
pip install -r requirements.txt
```

### 4. Set Environment Variables
```bash
# Windows (PowerShell):
$env:SECRET_KEY="your-secret-key-here"
$env:PORT="5000"

# macOS/Linux:
export SECRET_KEY=your-secret-key-here
export PORT=5000
```

### 5. Run Application
```bash
python app.py
```

### 6. Access Application
Open your browser and navigate to:
```
http://localhost:5000
```

## Production Deployment

### Heroku

1. Install Heroku CLI
2. Login: `heroku login`
3. Create app: `heroku create your-app-name`
4. Set secret key: `heroku config:set SECRET_KEY=$(python -c "import secrets; print(secrets.token_hex(32))")`
5. Deploy: `git push heroku main`

### Docker (Optional)

Create a `Dockerfile`:
```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
CMD ["gunicorn", "app:app", "--bind", "0.0.0.0:8000"]
```

Build and run:
```bash
docker build -t metaforge .
docker run -p 8000:8000 -e SECRET_KEY=your-key metaforge
```

## Troubleshooting

### Port Already in Use
Change the port in `app.py` or set `PORT` environment variable.

### Import Errors
Make sure all dependencies are installed: `pip install -r requirements.txt`

### File Upload Issues
Check that `uploads/` and `processed/` directories exist and are writable.

## Need Help?

Open an issue on GitHub or check the main README.md for more information.

