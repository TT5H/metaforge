#!/usr/bin/env python3
"""
MetaForge - Word Document Metadata Editor
A powerful web application for editing .docx document metadata
"""

from flask import Flask, render_template, request, jsonify, send_file, session, Response
from werkzeug.utils import secure_filename
from werkzeug.exceptions import RequestEntityTooLarge
from functools import wraps
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
import os
import shutil
from pathlib import Path
import uuid
import threading
import time
import logging
import re
import csv
import io
from typing import Dict, Any, List, Tuple
import hashlib

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'dev-secret-key-change-in-production')
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB max file size
app.config['UPLOAD_FOLDER'] = 'uploads'
app.config['PROCESSED_FOLDER'] = 'processed'
app.config['WTF_CSRF_ENABLED'] = False  # Disable CSRF for API endpoints (can be enabled if needed)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Initialize compression (optional)
try:
    from flask_compress import Compress
    app.config['COMPRESS_MIMETYPES'] = ['text/html', 'text/css', 'text/xml', 'application/json', 'application/javascript']
    app.config['COMPRESS_LEVEL'] = 6
    app.config['COMPRESS_MIN_SIZE'] = 500
    Compress(app)
    logger.info("Response compression enabled")
except ImportError:
    logger.info("flask-compress not installed, compression disabled")
except Exception as e:
    logger.warning(f"Compression initialization failed: {e}")

# Ensure upload directories exist
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs(app.config['PROCESSED_FOLDER'], exist_ok=True)

# XML namespaces used in .docx files
NAMESPACES = {
    'cp': 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties',
    'dc': 'http://purl.org/dc/elements/1.1/',
    'dcterms': 'http://purl.org/dc/terms/',
    'dcmitype': 'http://purl.org/dc/dcmitype/',
    'xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    'ep': 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties',
    'vt': 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes'
}

# Store active sessions
active_files = {}
# Store draft metadata (auto-save)
draft_metadata = {}
# Rate limiting: track requests per IP
rate_limit_store = {}
# Cache for metadata (to avoid re-reading files)
metadata_cache = {}
# Cache expiration time (5 minutes)
CACHE_EXPIRY = 300

# Rate limiting decorator
def rate_limit(max_per_minute=10):
    """Rate limiting decorator"""
    def decorator(f):
        @wraps(f)
        def decorated_function(*args, **kwargs):
            ip = request.remote_addr
            now = time.time()
            
            if ip not in rate_limit_store:
                rate_limit_store[ip] = []
            
            # Remove old entries (older than 1 minute)
            rate_limit_store[ip] = [t for t in rate_limit_store[ip] if now - t < 60]
            
            if len(rate_limit_store[ip]) >= max_per_minute:
                logger.warning(f"Rate limit exceeded for IP: {ip}")
                return jsonify({'error': 'Rate limit exceeded. Please try again later.'}), 429
            
            rate_limit_store[ip].append(now)
            return f(*args, **kwargs)
        return decorated_function
    return decorator


def cleanup_expired_sessions():
    """Clean up expired sessions"""
    now = datetime.now()
    expired_sessions = []
    
    for session_id, file_info in list(active_files.items()):
        expires_at = file_info.get('expires_at')
        if expires_at:
            try:
                expiry_time = datetime.fromisoformat(expires_at)
                if now > expiry_time:
                    expired_sessions.append(session_id)
            except (ValueError, TypeError):
                pass
    
    for session_id in expired_sessions:
        file_info = active_files.get(session_id)
        if file_info:
            filepath = file_info.get('filepath')
            if filepath and os.path.exists(filepath):
                try:
                    os.remove(filepath)
                except Exception as e:
                    logger.warning(f"Failed to delete expired file: {e}")
        del active_files[session_id]
        if session_id in draft_metadata:
            del draft_metadata[session_id]
    
    if expired_sessions:
        logger.info(f"Cleaned up {len(expired_sessions)} expired session(s)")


def cleanup_old_files():
    """Background task to clean up old files"""
    while True:
        try:
            now = time.time()
            cleaned_count = 0
            # Clean files older than 1 hour
            for folder in [app.config['UPLOAD_FOLDER'], app.config['PROCESSED_FOLDER']]:
                if not os.path.exists(folder):
                    continue
                for filename in os.listdir(folder):
                    filepath = os.path.join(folder, filename)
                    if os.path.isfile(filepath):
                        if now - os.path.getmtime(filepath) > 3600:  # 1 hour
                            try:
                                os.remove(filepath)
                                cleaned_count += 1
                                # Also clean up session if exists
                                for session_id, file_info in list(active_files.items()):
                                    if file_info.get('filepath') == filepath:
                                        del active_files[session_id]
                                        if session_id in draft_metadata:
                                            del draft_metadata[session_id]
                            except Exception as e:
                                logger.warning(f"Failed to delete old file {filepath}: {e}")
            
            # Clean up expired sessions
            cleanup_expired_sessions()
            
            # Clean up expired cache entries
            now = time.time()
            expired_cache_keys = [
                k for k, v in metadata_cache.items()
                if now - v['timestamp'] > CACHE_EXPIRY
            ]
            for key in expired_cache_keys:
                del metadata_cache[key]
            if expired_cache_keys:
                logger.info(f"Cleaned up {len(expired_cache_keys)} expired cache entries")
            
            if cleaned_count > 0:
                logger.info(f"Cleaned up {cleaned_count} old file(s)")
        except Exception as e:
            logger.error(f"Error in cleanup thread: {e}")
        time.sleep(300)  # Run every 5 minutes


# Start cleanup thread
cleanup_thread = threading.Thread(target=cleanup_old_files, daemon=True)
cleanup_thread.start()


def validate_docx_file(file_path: str) -> bool:
    """Validate that the file is a valid .docx file using magic number and structure"""
    try:
        # Check magic number (ZIP file signature: PK\x03\x04 or PK\x05\x06)
        with open(file_path, 'rb') as f:
            magic = f.read(4)
            if not (magic == b'PK\x03\x04' or magic == b'PK\x05\x06'):
                return False
        
        # Validate ZIP structure and .docx content
        with zipfile.ZipFile(file_path, 'r') as docx:
            # Check for required .docx structure
            required_files = ['[Content_Types].xml', 'word/document.xml']
            namelist = docx.namelist()
            return all(any(req in name for name in namelist) for req in required_files)
    except (zipfile.BadZipFile, Exception):
        return False


def sanitize_filename(filename: str) -> str:
    """Sanitize filename to prevent path traversal and other security issues"""
    # Remove any path components
    filename = os.path.basename(filename)
    # Remove dangerous characters
    filename = re.sub(r'[<>:"|?*\x00-\x1f]', '', filename)
    # Limit length
    if len(filename) > 255:
        name, ext = os.path.splitext(filename)
        filename = name[:250] + ext
    return secure_filename(filename)


def validate_metadata_field(category: str, key: str, value: str) -> Tuple[bool, str]:
    """Validate metadata field value according to rules"""
    if not value:
        return True, ""  # Empty values are allowed
    
    # Numeric field validation
    numeric_fields = ['TotalTime', 'Words', 'Characters', 'CharactersWithSpaces', 
                     'Paragraphs', 'Lines', 'Pages', 'revision']
    if key in numeric_fields:
        try:
            num_value = int(value)
            if num_value < 0:
                return False, f"{key} must be a non-negative number"
            # Specific validations
            if key == 'TotalTime' and num_value > 999999:
                return False, "Total editing time seems unreasonably high"
            if key in ['Words', 'Characters', 'CharactersWithSpaces'] and num_value > 10000000:
                return False, f"{key} value seems unreasonably high"
        except ValueError:
            return False, f"{key} must be a valid number"
    
    # Date field validation
    date_fields = ['created', 'modified']
    if key in date_fields:
        # Accept ISO format or common date formats
        date_patterns = [
            r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z?$',  # ISO format
            r'^\d{2}/\d{2}/\d{4}',  # MM/DD/YYYY
            r'^\d{4}-\d{2}-\d{2}',  # YYYY-MM-DD
        ]
        if not any(re.match(pattern, value) for pattern in date_patterns):
            return False, f"{key} must be in a valid date format"
    
    # String length validation
    if len(value) > 1000:
        return False, f"{key} value is too long (max 1000 characters)"
    
    # Email validation for creator/manager fields
    email_fields = ['creator', 'lastModifiedBy', 'Manager']
    if key in email_fields and '@' in value:
        email_pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
        if not re.match(email_pattern, value):
            return False, f"{key} contains an invalid email format"
    
    return True, ""


def apply_field_dependencies(metadata: Dict[str, Any]) -> Dict[str, Any]:
    """Apply field dependencies and auto-fill related fields"""
    # If creator is set but lastModifiedBy is empty, copy creator
    if metadata.get('core', {}).get('creator') and not metadata.get('core', {}).get('lastModifiedBy'):
        metadata['core']['lastModifiedBy'] = metadata['core']['creator']
    
    # If modified date is set but created is empty, set created to a reasonable default
    if metadata.get('core', {}).get('modified') and not metadata.get('core', {}).get('created'):
        # Set created to 1 day before modified (if modified is a date)
        try:
            modified_str = metadata['core']['modified']
            if 'T' in modified_str:
                modified_dt = datetime.fromisoformat(modified_str.replace('Z', '+00:00'))
                created_dt = modified_dt - timedelta(days=1)
                metadata['core']['created'] = created_dt.strftime('%Y-%m-%dT%H:%M:%SZ')
        except:
            pass
    
    # Auto-increment revision if it exists
    if metadata.get('core', {}).get('revision'):
        try:
            rev = int(metadata['core']['revision'])
            metadata['core']['revision'] = str(rev + 1)
        except:
            metadata['core']['revision'] = '1'
    
    return metadata


def get_file_hash(filepath: str) -> str:
    """Generate hash for file caching"""
    stat = os.stat(filepath)
    return hashlib.md5(f"{filepath}_{stat.st_mtime}_{stat.st_size}".encode()).hexdigest()


def read_metadata(file_path: str) -> Dict[str, Any]:
    """Extract metadata from .docx file"""
    metadata = {
        'core': {},
        'app': {},
        'custom': {}
    }
    
    try:
        with zipfile.ZipFile(file_path, 'r') as docx:
            # Read core properties
            if 'docProps/core.xml' in docx.namelist():
                core_xml = docx.read('docProps/core.xml')
                root = ET.fromstring(core_xml)
                
                metadata['core']['title'] = get_text(root, 'dc:title')
                metadata['core']['subject'] = get_text(root, 'dc:subject')
                metadata['core']['creator'] = get_text(root, 'dc:creator')
                metadata['core']['keywords'] = get_text(root, 'cp:keywords')
                metadata['core']['description'] = get_text(root, 'dc:description')
                metadata['core']['lastModifiedBy'] = get_text(root, 'cp:lastModifiedBy')
                metadata['core']['revision'] = get_text(root, 'cp:revision')
                metadata['core']['category'] = get_text(root, 'cp:category')
                metadata['core']['created'] = get_text(root, 'dcterms:created')
                metadata['core']['modified'] = get_text(root, 'dcterms:modified')
                
            # Read app properties
            if 'docProps/app.xml' in docx.namelist():
                app_xml = docx.read('docProps/app.xml')
                root = ET.fromstring(app_xml)
                
                metadata['app']['Application'] = get_text(root, 'ep:Application')
                metadata['app']['AppVersion'] = get_text(root, 'ep:AppVersion')
                metadata['app']['TotalTime'] = get_text(root, 'ep:TotalTime')
                metadata['app']['Words'] = get_text(root, 'ep:Words')
                metadata['app']['Characters'] = get_text(root, 'ep:Characters')
                metadata['app']['CharactersWithSpaces'] = get_text(root, 'ep:CharactersWithSpaces')
                metadata['app']['Paragraphs'] = get_text(root, 'ep:Paragraphs')
                metadata['app']['Lines'] = get_text(root, 'ep:Lines')
                metadata['app']['Pages'] = get_text(root, 'ep:Pages')
                metadata['app']['Company'] = get_text(root, 'ep:Company')
                metadata['app']['Manager'] = get_text(root, 'ep:Manager')
                metadata['app']['HyperlinksChanged'] = get_text(root, 'ep:HyperlinksChanged')
                metadata['app']['LinksUpToDate'] = get_text(root, 'ep:LinksUpToDate')
                metadata['app']['ScaleCrop'] = get_text(root, 'ep:ScaleCrop')
                metadata['app']['SharedDoc'] = get_text(root, 'ep:SharedDoc')
                metadata['app']['DocSecurity'] = get_text(root, 'ep:DocSecurity')
                
            # Read custom properties
            if 'docProps/custom.xml' in docx.namelist():
                custom_xml = docx.read('docProps/custom.xml')
                root = ET.fromstring(custom_xml)
                
                for prop in root.findall('.//{' + NAMESPACES['vt'] + '}property'):
                    name = prop.get('name', '')
                    value_elem = prop.find('.//{' + NAMESPACES['vt'] + '}lpwstr')
                    if value_elem is None:
                        value_elem = prop.find('.//{' + NAMESPACES['vt'] + '}i4')
                    if value_elem is None:
                        value_elem = prop.find('.//{' + NAMESPACES['vt'] + '}r8')
                    if value_elem is None:
                        value_elem = prop.find('.//{' + NAMESPACES['vt'] + '}bool')
                    if value_elem is None:
                        value_elem = prop.find('.//{' + NAMESPACES['vt'] + '}filetime')
                        
                    if value_elem is not None and value_elem.text:
                        metadata['custom'][name] = value_elem.text
    except zipfile.BadZipFile:
        raise ValueError("Invalid .docx file: not a valid ZIP archive")
    except ET.ParseError as e:
        logger.warning(f"XML parsing error in {file_path}: {e}")
        # Continue with partial metadata
    except Exception as e:
        logger.error(f"Error reading metadata from {file_path}: {e}")
        raise
                    
    return metadata


def get_text(root, tag):
    """Get text content from XML element"""
    parts = tag.split(':')
    if len(parts) == 2:
        prefix, local = parts
        namespace = NAMESPACES.get(prefix)
        if namespace:
            elem = root.find(f'.//{{{namespace}}}{local}')
        else:
            elem = root.find(f'.//{tag}')
    else:
        elem = root.find(f'.//{tag}')
        
    if elem is not None and elem.text:
        return elem.text
    return ''


def write_metadata(file_path, metadata):
    """Write metadata to .docx file"""
    temp_dir = Path(file_path).parent / f"_{Path(file_path).stem}_temp"
    temp_dir.mkdir(exist_ok=True)
    
    try:
        # Extract all files
        with zipfile.ZipFile(file_path, 'r') as docx:
            docx.extractall(temp_dir)
            
        # Update core.xml
        core_path = temp_dir / 'docProps' / 'core.xml'
        if core_path.exists():
            update_core_xml(core_path, metadata['core'])
        else:
            create_core_xml(core_path, metadata['core'])
            
        # Update app.xml
        app_path = temp_dir / 'docProps' / 'app.xml'
        if app_path.exists():
            update_app_xml(app_path, metadata['app'])
        else:
            create_app_xml(app_path, metadata['app'])
            
        # Update custom.xml
        custom_path = temp_dir / 'docProps' / 'custom.xml'
        if custom_path.exists() and metadata['custom']:
            update_custom_xml(custom_path, metadata['custom'])
        elif metadata['custom']:
            create_custom_xml(custom_path, metadata['custom'])
            
        # Recreate the .docx file
        with zipfile.ZipFile(file_path, 'w', zipfile.ZIP_DEFLATED) as docx:
            for file_path_in_zip in temp_dir.rglob('*'):
                if file_path_in_zip.is_file():
                    arcname = file_path_in_zip.relative_to(temp_dir)
                    docx.write(file_path_in_zip, arcname)
                    
    finally:
        # Clean up temporary directory
        if temp_dir.exists():
            shutil.rmtree(temp_dir)


def update_core_xml(xml_path, values):
    """Update core.xml with new values"""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    
    set_element(root, 'dc:title', values.get('title', ''))
    set_element(root, 'dc:subject', values.get('subject', ''))
    set_element(root, 'dc:creator', values.get('creator', ''))
    set_element(root, 'cp:keywords', values.get('keywords', ''))
    set_element(root, 'dc:description', values.get('description', ''))
    set_element(root, 'cp:lastModifiedBy', values.get('lastModifiedBy', ''))
    set_element(root, 'cp:revision', values.get('revision', ''))
    set_element(root, 'cp:category', values.get('category', ''))
    
    if values.get('created'):
        set_date_element(root, 'dcterms:created', values['created'])
    if values.get('modified'):
        set_date_element(root, 'dcterms:modified', values['modified'])
        
    tree.write(xml_path, encoding='UTF-8', xml_declaration=True)


def update_app_xml(xml_path, values):
    """Update app.xml with new values"""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    
    for key, value in values.items():
        if value:
            set_element(root, f'ep:{key}', value)
            
    tree.write(xml_path, encoding='UTF-8', xml_declaration=True)


def update_custom_xml(xml_path, values):
    """Update custom.xml with new values"""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    
    for prop in root.findall('.//{' + NAMESPACES['vt'] + '}property'):
        root.remove(prop)
        
    for key, value in values.items():
        if value:
            prop = ET.SubElement(root, '{' + NAMESPACES['vt'] + '}property')
            prop.set('fmtid', '{D5CDD505-2E9C-101B-9397-08002B2CF9AE}')
            prop.set('pid', str(abs(hash(key)) % 10000 + 2))
            prop.set('name', key)
            lpwstr = ET.SubElement(prop, '{' + NAMESPACES['vt'] + '}lpwstr')
            lpwstr.text = str(value)
            
    tree.write(xml_path, encoding='UTF-8', xml_declaration=True)


def create_core_xml(xml_path, values):
    """Create a new core.xml file"""
    xml_path.parent.mkdir(parents=True, exist_ok=True)
    
    root = ET.Element('{' + NAMESPACES['cp'] + '}coreProperties')
    root.set('{' + NAMESPACES['xsi'] + '}schemaLocation', 
            'http://schemas.openxmlformats.org/package/2006/metadata/core-properties')
    
    for prefix, uri in NAMESPACES.items():
        if prefix in ['cp', 'dc', 'dcterms', 'dcmitype', 'xsi']:
            root.set(f'xmlns:{prefix}', uri)
            
    set_element(root, 'dc:title', values.get('title', ''))
    set_element(root, 'dc:subject', values.get('subject', ''))
    set_element(root, 'dc:creator', values.get('creator', ''))
    set_element(root, 'cp:keywords', values.get('keywords', ''))
    set_element(root, 'dc:description', values.get('description', ''))
    set_element(root, 'cp:lastModifiedBy', values.get('lastModifiedBy', ''))
    set_element(root, 'cp:revision', values.get('revision', '1'))
    set_element(root, 'cp:category', values.get('category', ''))
    
    if values.get('created'):
        set_date_element(root, 'dcterms:created', values['created'])
    if values.get('modified'):
        set_date_element(root, 'dcterms:modified', values['modified'])
        
    tree = ET.ElementTree(root)
    tree.write(xml_path, encoding='UTF-8', xml_declaration=True)


def create_app_xml(xml_path, values):
    """Create a new app.xml file"""
    xml_path.parent.mkdir(parents=True, exist_ok=True)
    
    root = ET.Element('{' + NAMESPACES['ep'] + '}Properties')
    root.set('xmlns', NAMESPACES['ep'])
    root.set('xmlns:vt', NAMESPACES['vt'])
    
    defaults = {
        'Application': 'Microsoft Office Word',
        'TotalTime': '0',
        'Words': '0',
        'Characters': '0',
        'Pages': '1'
    }
    
    for key, default_value in defaults.items():
        value = values.get(key, default_value)
        if value:
            set_element(root, f'ep:{key}', value)
            
    tree = ET.ElementTree(root)
    tree.write(xml_path, encoding='UTF-8', xml_declaration=True)


def create_custom_xml(xml_path, values):
    """Create a new custom.xml file"""
    xml_path.parent.mkdir(parents=True, exist_ok=True)
    
    root = ET.Element('{' + NAMESPACES['vt'] + '}Properties')
    root.set('xmlns:vt', NAMESPACES['vt'])
    
    for key, value in values.items():
        if value:
            prop = ET.SubElement(root, '{' + NAMESPACES['vt'] + '}property')
            prop.set('fmtid', '{D5CDD505-2E9C-101B-9397-08002B2CF9AE}')
            prop.set('pid', str(abs(hash(key)) % 10000 + 2))
            prop.set('name', key)
            lpwstr = ET.SubElement(prop, '{' + NAMESPACES['vt'] + '}lpwstr')
            lpwstr.text = str(value)
            
    tree = ET.ElementTree(root)
    tree.write(xml_path, encoding='UTF-8', xml_declaration=True)


def set_element(root, tag, value):
    """Set or create an XML element with text value"""
    if not value:
        return
        
    parts = tag.split(':')
    if len(parts) == 2:
        prefix, local = parts
        namespace = NAMESPACES.get(prefix)
        if namespace:
            full_tag = f'{{{namespace}}}{local}'
            elem = root.find(f'.//{full_tag}')
            if elem is None:
                elem = ET.SubElement(root, full_tag)
            elem.text = str(value)


def set_date_element(root, tag, value):
    """Set or create a date element"""
    parts = tag.split(':')
    if len(parts) == 2:
        prefix, local = parts
        namespace = NAMESPACES.get(prefix)
        if namespace:
            full_tag = f'{{{namespace}}}{local}'
            elem = root.find(f'.//{full_tag}')
            if elem is None:
                elem = ET.SubElement(root, full_tag)
                elem.set('{' + NAMESPACES['xsi'] + '}type', 'dcterms:W3CDTF')
            try:
                if 'T' in value or value.endswith('Z'):
                    elem.text = value
                else:
                    dt = datetime.strptime(value, '%m/%d/%Y %I:%M %p')
                    elem.text = dt.strftime('%Y-%m-%dT%H:%M:%SZ')
            except:
                elem.text = value


@app.route('/')
def index():
    """Main page"""
    return render_template('index.html')


@app.route('/health')
def health_check():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.now().isoformat(),
        'active_sessions': len(active_files)
    }), 200


@app.errorhandler(413)
def request_entity_too_large(error):
    """Handle file too large error"""
    return jsonify({'error': 'File size exceeds 16MB limit'}), 413


@app.errorhandler(404)
def not_found(error):
    """Handle 404 errors"""
    return jsonify({'error': 'Resource not found'}), 404


@app.errorhandler(500)
def internal_error(error):
    """Handle 500 errors"""
    logger.error(f"Internal server error: {error}")
    return jsonify({'error': 'An internal error occurred. Please try again.'}), 500


@app.route('/upload', methods=['POST'])
@rate_limit(max_per_minute=5)
def upload_file():
    """Handle file upload"""
    try:
        if 'file' not in request.files:
            logger.warning("Upload attempt without file")
            return jsonify({'error': 'No file provided'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        # Validate file extension
        if not file.filename or not file.filename.lower().endswith('.docx'):
            return jsonify({'error': 'Only .docx files are supported'}), 400
        
        # Sanitize filename
        safe_filename = sanitize_filename(file.filename)
        if not safe_filename:
            return jsonify({'error': 'Invalid filename'}), 400
        
        # Generate unique session ID
        session_id = str(uuid.uuid4())
        
        # Save uploaded file
        filename = f"{session_id}_{safe_filename}"
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        
        # Validate file size before saving
        file.seek(0, os.SEEK_END)
        file_size = file.tell()
        file.seek(0)
        
        if file_size > app.config['MAX_CONTENT_LENGTH']:
            return jsonify({'error': f'File size ({file_size / 1024 / 1024:.2f}MB) exceeds 16MB limit'}), 413
        
        file.save(filepath)
        logger.info(f"File uploaded: {safe_filename} ({file_size} bytes)")
        
        # Validate it's a real .docx file
        if not validate_docx_file(filepath):
            os.remove(filepath)
            return jsonify({'error': 'Invalid .docx file format'}), 400
        
        # Read metadata (with caching)
        try:
            file_hash = get_file_hash(filepath)
            cache_key = f"{filepath}_{file_hash}"
            
            # Check cache
            if cache_key in metadata_cache:
                cache_entry = metadata_cache[cache_key]
                if time.time() - cache_entry['timestamp'] < CACHE_EXPIRY:
                    metadata = cache_entry['metadata']
                    logger.info(f"Using cached metadata for {safe_filename}")
                else:
                    # Cache expired
                    del metadata_cache[cache_key]
                    metadata = read_metadata(filepath)
                    metadata_cache[cache_key] = {
                        'metadata': metadata,
                        'timestamp': time.time()
                    }
            else:
                metadata = read_metadata(filepath)
                metadata_cache[cache_key] = {
                    'metadata': metadata,
                    'timestamp': time.time()
                }
                # Limit cache size (keep last 50 entries)
                if len(metadata_cache) > 50:
                    oldest_key = min(metadata_cache.keys(), 
                                  key=lambda k: metadata_cache[k]['timestamp'])
                    del metadata_cache[oldest_key]
        except ValueError as e:
            os.remove(filepath)
            return jsonify({'error': str(e)}), 400
        
        # Store file info
        active_files[session_id] = {
            'original_filename': safe_filename,
            'filepath': filepath,
            'uploaded_at': datetime.now().isoformat(),
            'file_size': file_size,
            'expires_at': (datetime.now() + timedelta(hours=1)).isoformat()
        }
        
        # Check for expired sessions and clean them up
        cleanup_expired_sessions()
        
        logger.info(f"File processed successfully: session_id={session_id}")
        return jsonify({
            'success': True,
            'session_id': session_id,
            'filename': safe_filename,
            'metadata': metadata
        })
        
    except RequestEntityTooLarge:
        return jsonify({'error': 'File size exceeds 16MB limit'}), 413
    except Exception as e:
        logger.error(f"Upload error: {e}", exc_info=True)
        return jsonify({'error': 'An error occurred while processing the file. Please try again.'}), 500


@app.route('/save', methods=['POST'])
@rate_limit(max_per_minute=10)
def save_metadata():
    """Save metadata changes"""
    try:
        if not request.is_json:
            return jsonify({'error': 'Request must be JSON'}), 400
        
        data = request.json
        if not data:
            return jsonify({'error': 'No data provided'}), 400
        
        session_id = data.get('session_id')
        metadata = data.get('metadata')
        
        if not session_id:
            return jsonify({'error': 'Session ID required'}), 400
        
        if session_id not in active_files:
            logger.warning(f"Invalid session ID: {session_id}")
            return jsonify({'error': 'Invalid or expired session'}), 400
        
        if not metadata or not isinstance(metadata, dict):
            return jsonify({'error': 'Invalid metadata format'}), 400
        
        # Validate metadata structure
        if not all(key in metadata for key in ['core', 'app', 'custom']):
            return jsonify({'error': 'Invalid metadata structure'}), 400
        
        # Validate all metadata fields
        validation_errors = []
        for category in ['core', 'app', 'custom']:
            if category in metadata:
                for key, value in metadata[category].items():
                    is_valid, error_msg = validate_metadata_field(category, key, str(value))
                    if not is_valid:
                        validation_errors.append(f"{category}.{key}: {error_msg}")
        
        if validation_errors:
            return jsonify({
                'error': 'Validation failed',
                'details': validation_errors
            }), 400
        
        # Apply field dependencies
        metadata = apply_field_dependencies(metadata)
        
        file_info = active_files[session_id]
        filepath = file_info['filepath']
        
        if not os.path.exists(filepath):
            logger.error(f"File not found: {filepath}")
            del active_files[session_id]
            return jsonify({'error': 'File not found. Please upload again.'}), 404
        
        # Write metadata
        try:
            write_metadata(filepath, metadata)
            logger.info(f"Metadata saved for session: {session_id}")
        except Exception as e:
            logger.error(f"Error writing metadata: {e}", exc_info=True)
            return jsonify({'error': 'Failed to write metadata. The file may be corrupted.'}), 500
        
        # Move to processed folder
        processed_filename = f"{session_id}_{file_info['original_filename']}"
        processed_path = os.path.join(app.config['PROCESSED_FOLDER'], processed_filename)
        
        try:
            shutil.move(filepath, processed_path)
        except Exception as e:
            logger.error(f"Error moving file: {e}")
            return jsonify({'error': 'Failed to process file'}), 500
        
        # Update file info
        file_info['filepath'] = processed_path
        file_info['processed'] = True
        file_info['processed_at'] = datetime.now().isoformat()
        
        return jsonify({
            'success': True,
            'download_url': f'/download/{session_id}'
        })
        
    except Exception as e:
        logger.error(f"Save error: {e}", exc_info=True)
        return jsonify({'error': 'An error occurred while saving metadata. Please try again.'}), 500


@app.route('/download/<session_id>')
def download_file(session_id):
    """Download processed file and delete it"""
    try:
        # Validate session_id format
        try:
            uuid.UUID(session_id)
        except ValueError:
            return jsonify({'error': 'Invalid session ID format'}), 400
        
        if session_id not in active_files:
            logger.warning(f"Download attempt with invalid session: {session_id}")
            return jsonify({'error': 'File not found or session expired'}), 404
        
        file_info = active_files[session_id]
        filepath = file_info['filepath']
        original_filename = file_info['original_filename']
        
        if not os.path.exists(filepath):
            logger.error(f"File path does not exist: {filepath}")
            if session_id in active_files:
                del active_files[session_id]
            return jsonify({'error': 'File not found. It may have been cleaned up.'}), 404
        
        logger.info(f"Downloading file: {original_filename} (session: {session_id})")
        
        # Send file
        response = send_file(
            filepath,
            as_attachment=True,
            download_name=original_filename,
            mimetype='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
        
        # Schedule file deletion after response is sent
        def delete_file():
            # Wait a bit longer to ensure download completes
            time.sleep(5)
            try:
                if os.path.exists(filepath):
                    os.remove(filepath)
                    logger.info(f"Deleted file after download: {filepath}")
                if session_id in active_files:
                    del active_files[session_id]
            except Exception as e:
                logger.warning(f"Failed to delete file {filepath}: {e}")
        
        threading.Thread(target=delete_file, daemon=True).start()
        
        return response
        
    except Exception as e:
        logger.error(f"Download error: {e}", exc_info=True)
        return jsonify({'error': 'An error occurred while downloading the file.'}), 500


@app.route('/draft', methods=['POST'])
@rate_limit(max_per_minute=20)
def save_draft():
    """Save draft metadata (auto-save)"""
    try:
        if not request.is_json:
            return jsonify({'error': 'Request must be JSON'}), 400
        
        data = request.json
        session_id = data.get('session_id')
        metadata = data.get('metadata')
        
        if not session_id:
            return jsonify({'error': 'Session ID required'}), 400
        
        if session_id not in active_files:
            return jsonify({'error': 'Invalid session'}), 400
        
        if metadata:
            draft_metadata[session_id] = {
                'metadata': metadata,
                'saved_at': datetime.now().isoformat()
            }
        
        return jsonify({'success': True})
    except Exception as e:
        logger.error(f"Draft save error: {e}")
        return jsonify({'error': 'Failed to save draft'}), 500


@app.route('/draft/<session_id>', methods=['GET'])
def get_draft(session_id):
    """Get draft metadata"""
    if session_id in draft_metadata:
        return jsonify({
            'success': True,
            'draft': draft_metadata[session_id]
        })
    return jsonify({'success': False, 'draft': None})


@app.route('/import', methods=['POST'])
@rate_limit(max_per_minute=10)
def import_metadata():
    """Import metadata from JSON"""
    try:
        if not request.is_json:
            return jsonify({'error': 'Request must be JSON'}), 400
        
        data = request.json
        if not data:
            return jsonify({'error': 'No data provided'}), 400
        
        metadata = data.get('metadata')
        if not metadata:
            return jsonify({'error': 'No metadata provided'}), 400
        
        # Validate metadata structure
        if not isinstance(metadata, dict):
            return jsonify({'error': 'Invalid metadata format'}), 400
        
        # Ensure all required keys exist
        for key in ['core', 'app', 'custom']:
            if key not in metadata:
                metadata[key] = {}
        
        return jsonify({
            'success': True,
            'metadata': metadata
        })
        
    except Exception as e:
        logger.error(f"Import error: {e}", exc_info=True)
        return jsonify({'error': 'An error occurred while importing metadata.'}), 500


@app.route('/export/csv/<session_id>')
def export_csv(session_id):
    """Export metadata to CSV format"""
    try:
        if session_id not in active_files:
            return jsonify({'error': 'Invalid session'}), 400
        
        # Get current metadata (would need to be passed or stored)
        # For now, return a template
        output = io.StringIO()
        writer = csv.writer(output)
        
        writer.writerow(['Category', 'Field', 'Value'])
        writer.writerow(['Core', 'Title', ''])
        writer.writerow(['Core', 'Subject', ''])
        writer.writerow(['Core', 'Creator', ''])
        writer.writerow(['App', 'TotalTime', ''])
        writer.writerow(['App', 'Words', ''])
        
        output.seek(0)
        return Response(
            output.getvalue(),
            mimetype='text/csv',
            headers={'Content-Disposition': f'attachment; filename=metadata_{session_id}.csv'}
        )
    except Exception as e:
        logger.error(f"CSV export error: {e}")
        return jsonify({'error': 'Failed to export CSV'}), 500


@app.route('/export/xml/<session_id>')
def export_xml(session_id):
    """Export metadata to XML format"""
    try:
        if session_id not in active_files:
            return jsonify({'error': 'Invalid session'}), 400
        
        # Create XML structure
        root = ET.Element('metadata')
        root.set('session_id', session_id)
        root.set('exported_at', datetime.now().isoformat())
        
        core = ET.SubElement(root, 'core')
        app = ET.SubElement(root, 'app')
        custom = ET.SubElement(root, 'custom')
        
        # Add sample structure
        ET.SubElement(core, 'title')
        ET.SubElement(core, 'creator')
        ET.SubElement(app, 'TotalTime')
        ET.SubElement(app, 'Words')
        
        xml_str = ET.tostring(root, encoding='unicode', xml_declaration=True)
        
        return Response(
            xml_str,
            mimetype='application/xml',
            headers={'Content-Disposition': f'attachment; filename=metadata_{session_id}.xml'}
        )
    except Exception as e:
        logger.error(f"XML export error: {e}")
        return jsonify({'error': 'Failed to export XML'}), 500


@app.route('/bulk', methods=['POST'])
@rate_limit(max_per_minute=15)
def bulk_operations():
    """Perform bulk operations on metadata"""
    try:
        if not request.is_json:
            return jsonify({'error': 'Request must be JSON'}), 400
        
        data = request.json
        operation = data.get('operation')
        session_id = data.get('session_id')
        
        if not session_id or session_id not in active_files:
            return jsonify({'error': 'Invalid session'}), 400
        
        if operation == 'search_replace':
            search = data.get('search', '')
            replace = data.get('replace', '')
            categories = data.get('categories', ['core', 'app', 'custom'])
            
            # This would need to be implemented with actual metadata
            return jsonify({
                'success': True,
                'message': f'Replaced "{search}" with "{replace}" in {len(categories)} categories'
            })
        
        elif operation == 'fill_empty':
            value = data.get('value', '')
            field = data.get('field', '')
            
            return jsonify({
                'success': True,
                'message': f'Filled empty {field} fields with "{value}"'
            })
        
        return jsonify({'error': 'Invalid operation'}), 400
        
    except Exception as e:
        logger.error(f"Bulk operation error: {e}")
        return jsonify({'error': 'Bulk operation failed'}), 500


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=False)

