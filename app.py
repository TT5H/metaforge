#!/usr/bin/env python3
"""
Word Document Metadata Editor - Web Application
Flask-based web app for editing .docx metadata
"""

from flask import Flask, render_template, request, jsonify, send_file, session
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime
import os
import shutil
from pathlib import Path
import uuid
import threading
import time

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'dev-secret-key-change-in-production')
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB max file size
app.config['UPLOAD_FOLDER'] = 'uploads'
app.config['PROCESSED_FOLDER'] = 'processed'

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


def cleanup_old_files():
    """Background task to clean up old files"""
    while True:
        try:
            now = time.time()
            # Clean files older than 1 hour
            for folder in [app.config['UPLOAD_FOLDER'], app.config['PROCESSED_FOLDER']]:
                for filename in os.listdir(folder):
                    filepath = os.path.join(folder, filename)
                    if os.path.isfile(filepath):
                        if now - os.path.getmtime(filepath) > 3600:  # 1 hour
                            try:
                                os.remove(filepath)
                            except:
                                pass
        except:
            pass
        time.sleep(300)  # Run every 5 minutes


# Start cleanup thread
cleanup_thread = threading.Thread(target=cleanup_old_files, daemon=True)
cleanup_thread.start()


def read_metadata(file_path):
    """Extract metadata from .docx file"""
    metadata = {
        'core': {},
        'app': {},
        'custom': {}
    }
    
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


@app.route('/upload', methods=['POST'])
def upload_file():
    """Handle file upload"""
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    if not file.filename.endswith('.docx'):
        return jsonify({'error': 'Only .docx files are supported'}), 400
    
    try:
        # Generate unique session ID
        session_id = str(uuid.uuid4())
        
        # Save uploaded file
        filename = f"{session_id}_{file.filename}"
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        
        # Read metadata
        metadata = read_metadata(filepath)
        
        # Store file info
        active_files[session_id] = {
            'original_filename': file.filename,
            'filepath': filepath,
            'uploaded_at': datetime.now().isoformat()
        }
        
        return jsonify({
            'success': True,
            'session_id': session_id,
            'filename': file.filename,
            'metadata': metadata
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/save', methods=['POST'])
def save_metadata():
    """Save metadata changes"""
    data = request.json
    session_id = data.get('session_id')
    metadata = data.get('metadata')
    
    if not session_id or session_id not in active_files:
        return jsonify({'error': 'Invalid session'}), 400
    
    try:
        file_info = active_files[session_id]
        filepath = file_info['filepath']
        
        # Write metadata
        write_metadata(filepath, metadata)
        
        # Move to processed folder
        processed_filename = f"{session_id}_{file_info['original_filename']}"
        processed_path = os.path.join(app.config['PROCESSED_FOLDER'], processed_filename)
        shutil.move(filepath, processed_path)
        
        # Update file info
        file_info['filepath'] = processed_path
        file_info['processed'] = True
        
        return jsonify({
            'success': True,
            'download_url': f'/download/{session_id}'
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/download/<session_id>')
def download_file(session_id):
    """Download processed file and delete it"""
    if session_id not in active_files:
        return jsonify({'error': 'File not found'}), 404
    
    try:
        file_info = active_files[session_id]
        filepath = file_info['filepath']
        original_filename = file_info['original_filename']
        
        if not os.path.exists(filepath):
            return jsonify({'error': 'File not found'}), 404
        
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
                if session_id in active_files:
                    del active_files[session_id]
            except Exception as e:
                # If deletion fails, it will be cleaned up by background task
                print(f"Failed to delete file: {e}")
        
        threading.Thread(target=delete_file, daemon=True).start()
        
        return response
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=False)

