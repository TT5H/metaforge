# GitHub Upload Instructions for MetaForge

Follow these steps to upload MetaForge to GitHub.

## Step 1: Initialize Git Repository

```bash
git init
```

## Step 2: Add All Files

```bash
git add .
```

## Step 3: Create Initial Commit

```bash
git commit -m "Initial commit: MetaForge - Word Document Metadata Editor v1.0.0"
```

## Step 4: Create Repository on GitHub

1. Go to [GitHub](https://github.com/new)
2. Repository name: `metaforge`
3. Description: `A powerful web application for editing .docx document metadata with advanced features`
4. Set to Public (or Private if preferred)
5. **DO NOT** initialize with README, .gitignore, or license (we already have these)
6. Click "Create repository"

## Step 5: Connect and Push

```bash
git remote add origin https://github.com/TT5H/metaforge.git
git branch -M main
git push -u origin main
```

## Step 6: Verify Upload

Visit: https://github.com/TT5H/metaforge

## Optional: Add Repository Topics

On GitHub, go to your repository settings and add topics:
- `python`
- `flask`
- `metadata-editor`
- `docx`
- `web-application`
- `document-processing`

## Optional: Enable GitHub Pages (if needed)

If you want to host documentation:
1. Go to Settings > Pages
2. Select source branch (main)
3. Select `/docs` folder (if you add one later)

## Repository Features Already Included

✅ Comprehensive README.md
✅ LICENSE file (MIT)
✅ CONTRIBUTING.md
✅ CHANGELOG.md
✅ .gitignore
✅ GitHub Actions workflow
✅ Issue templates
✅ Pull request template

Your repository is ready! 🚀

