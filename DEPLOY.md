# Quick Deployment Guide

## Deploy to Heroku in 5 Steps

1. **Install Heroku CLI** (if not already installed)
   - Download from: https://devcenter.heroku.com/articles/heroku-cli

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

## Important Notes

- **SECRET_KEY**: Must be set for production. Use a strong random string.
- **File Cleanup**: Files are automatically deleted after download and after 1 hour.
- **File Size Limit**: Maximum 16MB per file (configurable in app.py).

## Troubleshooting

- If deployment fails, check logs: `heroku logs --tail`
- Make sure all files are committed: `git status`
- Verify Procfile exists and contains: `web: gunicorn app:app`

## Local Testing

Before deploying, test locally:

```bash
pip install -r requirements.txt
export SECRET_KEY=test-key
python app.py
```

Then visit: http://localhost:5000

