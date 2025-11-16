let currentSessionId = null;
let currentMetadata = null;
let originalMetadata = null;
let isDarkMode = localStorage.getItem('darkMode') === 'true';
let historyStack = [];
let historyIndex = -1;
let autoSaveInterval = null;
let lastSaveTime = null;

// Initialize dark mode
if (isDarkMode) {
    document.documentElement.classList.add('dark');
    updateDarkModeIcon();
}

// File upload handling
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const uploadProgress = document.getElementById('uploadProgress');
const uploadCard = document.getElementById('uploadCard');
const metadataEditor = document.getElementById('metadataEditor');
const downloadSection = document.getElementById('downloadSection');

// Toast notification system
function showToast(message, type = 'info', duration = 3000) {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    
    const colors = {
        success: 'bg-green-500',
        error: 'bg-red-500',
        warning: 'bg-yellow-500',
        info: 'bg-blue-500'
    };
    
    const icons = {
        success: 'fa-check-circle',
        error: 'fa-exclamation-circle',
        warning: 'fa-exclamation-triangle',
        info: 'fa-info-circle'
    };
    
    toast.className = `toast ${colors[type]} text-white px-6 py-4 rounded-lg shadow-xl flex items-center gap-3 min-w-[300px] max-w-md`;
    toast.innerHTML = `
        <i class="fas ${icons[type]} text-xl"></i>
        <span class="flex-1">${message}</span>
        <button onclick="this.parentElement.remove()" class="text-white/80 hover:text-white">
            <i class="fas fa-times"></i>
        </button>
    `;
    
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, duration);
}

// Dark mode toggle
function toggleDarkMode() {
    isDarkMode = !isDarkMode;
    document.documentElement.classList.toggle('dark', isDarkMode);
    localStorage.setItem('darkMode', isDarkMode);
    updateDarkModeIcon();
    showToast(`Dark mode ${isDarkMode ? 'enabled' : 'disabled'}`, 'info', 2000);
}

function updateDarkModeIcon() {
    const icon = document.getElementById('darkModeIcon');
    icon.className = isDarkMode ? 'fas fa-sun' : 'fas fa-moon';
}

// Keyboard shortcuts
function toggleShortcuts() {
    const modal = document.getElementById('shortcutsModal');
    modal.classList.toggle('hidden');
    modal.classList.toggle('flex');
}

document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) {
        if (e.key === 'o') {
            e.preventDefault();
            if (uploadCard && !uploadCard.classList.contains('hidden')) {
                fileInput.click();
            }
        } else if (e.key === 's') {
            e.preventDefault();
            if (metadataEditor && !metadataEditor.classList.contains('hidden')) {
                saveMetadata();
            }
        } else if (e.key === 'f') {
            e.preventDefault();
            const searchInput = document.getElementById('searchInput');
            if (searchInput) {
                searchInput.focus();
            }
        } else if (e.key === 'z' && !e.shiftKey) {
            // Allow undo even when typing in input fields
            if (metadataEditor && !metadataEditor.classList.contains('hidden')) {
                e.preventDefault();
                undo();
            }
        } else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) {
            // Allow redo even when typing in input fields
            if (metadataEditor && !metadataEditor.classList.contains('hidden')) {
                e.preventDefault();
                redo();
            }
        }
    } else if (e.key === 'Escape') {
        if (metadataEditor && !metadataEditor.classList.contains('hidden')) {
            resetForm();
        }
        const modal = document.getElementById('shortcutsModal');
        if (!modal.classList.contains('hidden')) {
            toggleShortcuts();
        }
    }
});

// Search/Filter functionality
function filterFields() {
    const searchTerm = document.getElementById('searchInput').value.toLowerCase();
    const clearBtn = document.getElementById('clearSearchBtn');
    
    if (searchTerm) {
        clearBtn.classList.remove('hidden');
    } else {
        clearBtn.classList.add('hidden');
    }
    
    document.querySelectorAll('input[data-category]').forEach(input => {
        const label = input.previousElementSibling;
        const fieldContainer = input.closest('.space-y-2');
        
        if (label && fieldContainer) {
            const labelText = label.textContent.toLowerCase();
            const matches = labelText.includes(searchTerm) || input.value.toLowerCase().includes(searchTerm);
            
            if (matches) {
                fieldContainer.classList.remove('hidden');
                fieldContainer.style.display = '';
            } else {
                fieldContainer.classList.add('hidden');
                fieldContainer.style.display = 'none';
            }
        }
    });
    
    // Highlight search term
    if (searchTerm) {
        document.querySelectorAll('input[data-category]').forEach(input => {
            const value = input.value.toLowerCase();
            if (value.includes(searchTerm)) {
                input.classList.add('ring-2', 'ring-yellow-400');
            } else {
                input.classList.remove('ring-2', 'ring-yellow-400');
            }
        });
    } else {
        document.querySelectorAll('input[data-category]').forEach(input => {
            input.classList.remove('ring-2', 'ring-yellow-400');
        });
    }
}

function clearSearch() {
    document.getElementById('searchInput').value = '';
    document.getElementById('clearSearchBtn').classList.add('hidden');
    filterFields();
}

// Export metadata as JSON
function exportMetadata() {
    if (!currentMetadata) {
        showToast('No metadata to export', 'warning');
        return;
    }
    
    const metadata = {
        core: {},
        app: {},
        custom: {}
    };
    
    document.querySelectorAll('input[data-category]').forEach(input => {
        const category = input.dataset.category;
        const key = input.dataset.key;
        const value = input.value.trim();
        
        if (value) {
            metadata[category][key] = value;
        }
    });
    
    const dataStr = JSON.stringify(metadata, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'metadata.json';
    link.click();
    URL.revokeObjectURL(url);
    
    showToast('Metadata exported successfully!', 'success');
}

// Import metadata from JSON
function importMetadata() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        try {
            const text = await file.text();
            const data = JSON.parse(text);
            
            // Validate structure
            if (!data || typeof data !== 'object') {
                throw new Error('Invalid JSON format');
            }
            
            // Ensure all required keys exist
            const metadata = {
                core: data.core || {},
                app: data.app || {},
                custom: data.custom || {}
            };
            
            // Load metadata into form
            if (metadata.core) {
                Object.keys(metadata.core).forEach(key => {
                    const input = document.getElementById(`core_${key}`);
                    if (input) {
                        input.value = metadata.core[key] || '';
                        input.dispatchEvent(new Event('input'));
                    }
                });
            }
            
            if (metadata.app) {
                Object.keys(metadata.app).forEach(key => {
                    const input = document.getElementById(`app_${key}`);
                    if (input) {
                        input.value = metadata.app[key] || '';
                        input.dispatchEvent(new Event('input'));
                    }
                });
            }
            
            if (metadata.custom) {
                // For custom properties, we need to add them if they don't exist
                Object.keys(metadata.custom).forEach(key => {
                    let input = document.getElementById(`custom_${key}`);
                    if (!input) {
                        // Add custom field if it doesn't exist
                        const customFields = document.getElementById('customFields');
                        const div = createField(key, key, metadata.custom[key], 'custom', 'fa-tag');
                        customFields.appendChild(div);
                    } else {
                        input.value = metadata.custom[key] || '';
                        input.dispatchEvent(new Event('input'));
                    }
                });
            }
            
            showToast('Metadata imported successfully!', 'success');
            showStatus('Metadata imported from JSON file', 'success');
        } catch (error) {
            showToast(`Import error: ${error.message}`, 'error');
            console.error('Import error:', error);
        }
    };
    input.click();
}

// Drag and drop
uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('border-4', 'border-indigo-500', 'bg-indigo-50', 'dark:bg-indigo-900/20');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('border-4', 'border-indigo-500', 'bg-indigo-50', 'dark:bg-indigo-900/20');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('border-4', 'border-indigo-500', 'bg-indigo-50', 'dark:bg-indigo-900/20');
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        handleFile(files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFile(e.target.files[0]);
    }
});

function displayMetadata(metadata) {
    // Core Properties
    const coreFields = document.getElementById('coreFields');
    coreFields.innerHTML = '';
    
    const coreFieldsList = [
        { key: 'title', label: 'Document Title', icon: 'fa-heading', help: 'The title of the document' },
        { key: 'subject', label: 'Subject', icon: 'fa-bookmark', help: 'Brief description of the document subject' },
        { key: 'creator', label: 'Author / Creator', icon: 'fa-user', help: 'Name of the person who created the document' },
        { key: 'keywords', label: 'Keywords', icon: 'fa-tags', help: 'Comma-separated keywords for searching' },
        { key: 'description', label: 'Description', icon: 'fa-align-left', help: 'Detailed description or abstract of the document' },
        { key: 'lastModifiedBy', label: 'Last Modified By', icon: 'fa-user-edit', help: 'Name of the person who last modified the document' },
        { key: 'revision', label: 'Revision Number', icon: 'fa-code-branch', help: 'Document revision or version number' },
        { key: 'category', label: 'Category', icon: 'fa-folder', help: 'Document category or classification' },
        { key: 'created', label: 'Created Date', icon: 'fa-calendar-plus', help: 'Date and time when the document was created (format: MM/DD/YYYY HH:MM AM/PM)' },
        { key: 'modified', label: 'Modified Date', icon: 'fa-calendar-check', help: 'Date and time when the document was last modified (format: MM/DD/YYYY HH:MM AM/PM)' }
    ];

    coreFieldsList.forEach(field => {
        const div = createField(field.key, field.label, metadata.core[field.key] || '', 'core', field.icon);
        coreFields.appendChild(div);
    });

    // App Properties
    const appFields = document.getElementById('appFields');
    appFields.innerHTML = '';
    
    const appFieldsList = [
        { key: 'Application', label: 'Application Name', icon: 'fa-desktop', help: 'Name of the application that created the document' },
        { key: 'AppVersion', label: 'Application Version', icon: 'fa-code', help: 'Version of the application used' },
        { key: 'TotalTime', label: 'Total Editing Time (minutes)', icon: 'fa-clock', help: 'Total time spent editing in minutes (e.g., 55 for 55 minutes)', validate: (v) => {
            if (!v) return true;
            const num = parseInt(v);
            return !isNaN(num) && num >= 0 && num <= 999999;
        }},
        { key: 'Words', label: 'Word Count', icon: 'fa-font', help: 'Total number of words in the document', validate: (v) => {
            if (!v) return true;
            const num = parseInt(v);
            return !isNaN(num) && num >= 0 && num <= 10000000;
        }},
        { key: 'Characters', label: 'Character Count', icon: 'fa-text-width', help: 'Total number of characters (excluding spaces)', validate: (v) => {
            if (!v) return true;
            const num = parseInt(v);
            return !isNaN(num) && num >= 0 && num <= 10000000;
        }},
        { key: 'CharactersWithSpaces', label: 'Characters (with spaces)', icon: 'fa-text-height', help: 'Total number of characters including spaces', validate: (v) => {
            if (!v) return true;
            const num = parseInt(v);
            return !isNaN(num) && num >= 0 && num <= 10000000;
        }},
        { key: 'Paragraphs', label: 'Paragraph Count', icon: 'fa-paragraph', help: 'Total number of paragraphs', validate: (v) => {
            if (!v) return true;
            const num = parseInt(v);
            return !isNaN(num) && num >= 0;
        }},
        { key: 'Lines', label: 'Line Count', icon: 'fa-grip-lines', help: 'Total number of lines', validate: (v) => {
            if (!v) return true;
            const num = parseInt(v);
            return !isNaN(num) && num >= 0;
        }},
        { key: 'Pages', label: 'Page Count', icon: 'fa-file-alt', help: 'Total number of pages', validate: (v) => {
            if (!v) return true;
            const num = parseInt(v);
            return !isNaN(num) && num >= 0;
        }},
        { key: 'Company', label: 'Company Name', icon: 'fa-building', help: 'Company name associated with the document' },
        { key: 'Manager', label: 'Manager Name', icon: 'fa-user-tie', help: 'Name of the manager or supervisor' },
        { key: 'HyperlinksChanged', label: 'Hyperlinks Changed', icon: 'fa-link', help: 'Indicates if hyperlinks have been changed' },
        { key: 'LinksUpToDate', label: 'Links Up To Date', icon: 'fa-sync', help: 'Indicates if links are up to date' },
        { key: 'ScaleCrop', label: 'Scale Crop', icon: 'fa-crop', help: 'Scale crop setting' },
        { key: 'SharedDoc', label: 'Shared Document', icon: 'fa-share-alt', help: 'Indicates if document is shared' },
        { key: 'DocSecurity', label: 'Document Security', icon: 'fa-lock', help: 'Document security level or password protection status' }
    ];

    appFieldsList.forEach(field => {
        const div = createField(field.key, field.label, metadata.app[field.key] || '', 'app', field.icon, field.help, field.validate);
        appFields.appendChild(div);
    });

    // Custom Properties
    const customFields = document.getElementById('customFields');
    customFields.innerHTML = '';
    
    if (metadata.custom && Object.keys(metadata.custom).length > 0) {
        Object.keys(metadata.custom).forEach(key => {
            const div = createField(key, key, metadata.custom[key] || '', 'custom', 'fa-tag');
            customFields.appendChild(div);
        });
    } else {
        customFields.innerHTML = `
            <div class="col-span-2 text-center py-12">
                <i class="fas fa-inbox text-5xl text-gray-300 dark:text-gray-600 mb-4"></i>
                <p class="text-gray-500 dark:text-gray-400 font-medium">No custom properties found</p>
                <p class="text-sm text-gray-400 dark:text-gray-500 mt-2">This document doesn't contain any custom metadata properties</p>
            </div>
        `;
    }
}

function createField(key, label, value, category = 'core', icon = 'fa-edit', helpText = '', validator = null) {
    const div = document.createElement('div');
    div.className = 'space-y-2';
    
    const labelContainer = document.createElement('div');
    labelContainer.className = 'flex items-center justify-between gap-2';
    
    const labelEl = document.createElement('label');
    labelEl.className = 'block text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2';
    labelEl.innerHTML = `<i class="fas ${icon} text-indigo-600 dark:text-indigo-400"></i><span>${label}</span>`;
    labelEl.setAttribute('for', `${category}_${key}`);
    
    // Add help icon if help text exists
    if (helpText) {
        const helpIcon = document.createElement('i');
        helpIcon.className = 'fas fa-question-circle text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-help text-xs';
        helpIcon.title = helpText;
        labelContainer.appendChild(labelEl);
        labelContainer.appendChild(helpIcon);
    } else {
        labelContainer.appendChild(labelEl);
    }
    
    const input = document.createElement('input');
    input.type = 'text';
    input.id = `${category}_${key}`;
    input.value = value || '';
    input.dataset.category = category;
    input.dataset.key = key;
    input.className = 'w-full px-4 py-3 border-2 border-gray-200 dark:border-gray-700 rounded-lg focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-2 focus:ring-indigo-200 dark:focus:ring-indigo-800 transition-all duration-200 outline-none bg-white dark:bg-gray-700 text-gray-800 dark:text-white';
    input.placeholder = `Enter ${label.toLowerCase()}...`;
    
    if (helpText) {
        input.title = helpText;
    }
    
    // Validation
    if (validator) {
        input.addEventListener('blur', () => {
            if (input.value && !validator(input.value)) {
                input.classList.add('border-red-500', 'shake');
                showToast(`Invalid value for ${label}`, 'error', 2000);
                setTimeout(() => {
                    input.classList.remove('shake');
                }, 500);
            } else {
                input.classList.remove('border-red-500');
            }
        });
        
        // Real-time validation for numeric fields
        input.addEventListener('input', () => {
            if (input.value && !validator(input.value)) {
                input.classList.add('border-yellow-500');
            } else {
                input.classList.remove('border-yellow-500', 'border-red-500');
            }
        });
    }
    
    // Field dependencies
    if (key === 'creator' && category === 'core') {
        input.addEventListener('blur', () => {
            const lastModifiedInput = document.getElementById('core_lastModifiedBy');
            if (lastModifiedInput && !lastModifiedInput.value && input.value) {
                lastModifiedInput.value = input.value;
                lastModifiedInput.dispatchEvent(new Event('input'));
            }
        });
    }
    
    input.addEventListener('input', () => {
        showStatus('Changes detected - remember to save your modifications!', 'warning');
        input.classList.remove('border-red-500');
        saveToHistory();
        // Trigger auto-save
        debounceAutoSave();
    });
    
    input.addEventListener('focus', () => {
        input.classList.add('shadow-md', 'scale-[1.02]');
    });
    
    input.addEventListener('blur', () => {
        input.classList.remove('shadow-md', 'scale-[1.02]');
    });
    
    div.appendChild(labelContainer);
    div.appendChild(input);
    
    if (helpText && helpText.length > 50) {
        // Show full help text below for longer descriptions
        const help = document.createElement('p');
        help.className = 'text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1';
        help.innerHTML = `<i class="fas fa-info-circle"></i> ${helpText}`;
        div.appendChild(help);
    }
    
    return div;
}

function switchTab(tabName, button) {
    // Update tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active', 'border-indigo-600', 'dark:border-indigo-400', 'bg-white', 'dark:bg-gray-800', 'text-indigo-600', 'dark:text-indigo-400');
        btn.classList.add('text-gray-700', 'dark:text-gray-300');
    });
    if (button) {
        button.classList.add('active', 'border-indigo-600', 'dark:border-indigo-400', 'bg-white', 'dark:bg-gray-800', 'text-indigo-600', 'dark:text-indigo-400');
        button.classList.remove('text-gray-700', 'dark:text-gray-300');
    }
    
    // Update tab panes
    document.querySelectorAll('.tab-pane').forEach(pane => {
        pane.classList.add('hidden');
        pane.classList.remove('active');
    });
    const activePane = document.getElementById(`${tabName}Tab`);
    activePane.classList.remove('hidden');
    activePane.classList.add('active');
}

async function saveMetadata() {
    if (!currentSessionId) {
        showToast('No file loaded. Please upload a document first.', 'error');
        return;
    }

    showStatus('Saving your changes...', 'info');
    showToast('Saving metadata...', 'info', 2000);
    
    // Collect all field values
    const metadata = {
        core: {},
        app: {},
        custom: {}
    };

    document.querySelectorAll('input[data-category]').forEach(input => {
        const category = input.dataset.category;
        const key = input.dataset.key;
        const value = input.value.trim();
        
        if (value) {
            metadata[category][key] = value;
        }
    });

    try {
        const response = await fetch('/save', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                session_id: currentSessionId,
                metadata: metadata
            })
        });

        const data = await response.json();

        if (data.success) {
            showToast('Metadata saved successfully!', 'success');
            showStatus('Metadata saved successfully! Your document is ready to download.', 'success');
            metadataEditor.classList.add('hidden');
            downloadSection.classList.remove('hidden');
            document.getElementById('downloadBtn').dataset.sessionId = currentSessionId;
        } else {
            // Handle validation errors
            if (data.details && Array.isArray(data.details)) {
                const errorMsg = 'Validation errors:\n' + data.details.join('\n');
                showToast(errorMsg, 'error', 5000);
                throw new Error(errorMsg);
            }
            throw new Error(data.error || 'Save failed');
        }
    } catch (error) {
        showToast(`Error: ${error.message}`, 'error');
        showStatus(`Error: ${error.message}`, 'error');
    }
}

function downloadFile() {
    const sessionId = document.getElementById('downloadBtn').dataset.sessionId;
    if (sessionId) {
        showToast('Starting download...', 'info', 2000);
        window.location.href = `/download/${sessionId}`;
        
        // Reset after download starts
        setTimeout(() => {
            resetApp();
        }, 2000);
    }
}

function resetForm() {
    if (originalMetadata) {
        displayMetadata(originalMetadata);
        showToast('Form reset to original values', 'info');
        showStatus('All fields have been reset to their original values.', 'info');
        clearSearch();
    }
}

function resetApp() {
    currentSessionId = null;
    currentMetadata = null;
    originalMetadata = null;
    
    // Stop auto-save
    stopAutoSave();
    
    uploadCard.classList.remove('hidden');
    metadataEditor.classList.add('hidden');
    downloadSection.classList.add('hidden');
    uploadArea.classList.remove('hidden');
    uploadProgress.classList.add('hidden');
    fileInput.value = '';
    clearSearch();
    showStatus('Ready to upload a new document.', 'info');
}

function startAutoSave() {
    stopAutoSave();
    // Auto-save every 30 seconds as backup
    autoSaveInterval = setInterval(() => {
        if (currentSessionId) {
            autoSaveDraft();
        }
    }, 30000);
}

function stopAutoSave() {
    if (autoSaveInterval) {
        clearInterval(autoSaveInterval);
        autoSaveInterval = null;
    }
    if (autoSaveTimeout) {
        clearTimeout(autoSaveTimeout);
        autoSaveTimeout = null;
    }
}

function showStatus(message, type = 'info') {
    const statusEl = document.getElementById('statusMessage');
    const statusIcon = document.getElementById('statusIcon');
    
    const icons = {
        success: '<i class="fas fa-check-circle text-green-500"></i>',
        error: '<i class="fas fa-exclamation-circle text-red-500"></i>',
        warning: '<i class="fas fa-exclamation-triangle text-yellow-500"></i>',
        info: '<i class="fas fa-info-circle text-blue-500"></i>'
    };
    
    const colors = {
        success: 'text-green-600 dark:text-green-400',
        error: 'text-red-600 dark:text-red-400',
        warning: 'text-yellow-600 dark:text-yellow-400',
        info: 'text-blue-600 dark:text-blue-400'
    };
    
    statusIcon.innerHTML = icons[type] || icons.info;
    statusEl.innerHTML = `<span class="${colors[type] || colors.info}">${message}</span>`;
}

// Templates storage
let templates = JSON.parse(localStorage.getItem('metadataTemplates') || '{}');
let currentFileName = '';

// Quick Actions
function setCurrentDate(field) {
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { 
        month: '2-digit', 
        day: '2-digit', 
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    
    const input = document.getElementById(`core_${field}`);
    if (input) {
        input.value = dateStr;
        input.dispatchEvent(new Event('input'));
        showToast(`${field === 'created' ? 'Created' : 'Modified'} date set to now`, 'success');
    }
}

function fillFromFilename() {
    if (!currentFileName) {
        showToast('No filename available', 'warning');
        return;
    }
    
    // Extract potential title from filename (remove extension, replace underscores/hyphens)
    let title = currentFileName.replace('.docx', '').replace(/_/g, ' ').replace(/-/g, ' ');
    title = title.split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    
    const titleInput = document.getElementById('core_title');
    if (titleInput && !titleInput.value) {
        titleInput.value = title;
        titleInput.dispatchEvent(new Event('input'));
    }
    
    // Try to extract keywords
    const keywords = currentFileName.replace('.docx', '').split(/[_\-\s]+/).filter(w => w.length > 2).join(', ');
    const keywordsInput = document.getElementById('core_keywords');
    if (keywordsInput && !keywordsInput.value) {
        keywordsInput.value = keywords;
        keywordsInput.dispatchEvent(new Event('input'));
    }
    
    showToast('Metadata filled from filename', 'success');
}

function clearAllFields() {
    if (!confirm('Are you sure you want to clear all fields?')) return;
    
    document.querySelectorAll('input[data-category]').forEach(input => {
        input.value = '';
        input.dispatchEvent(new Event('input'));
    });
    
    showToast('All fields cleared', 'info');
}

// Change Preview
function showChangePreview() {
    if (!originalMetadata) {
        showToast('No original metadata to compare', 'warning');
        return;
    }
    
    const modal = document.getElementById('changePreviewModal');
    const content = document.getElementById('changePreviewContent');
    content.innerHTML = '';
    
    const current = getCurrentMetadata();
    const changes = [];
    
    // Compare core properties
    Object.keys({...originalMetadata.core, ...current.core}).forEach(key => {
        const oldVal = originalMetadata.core[key] || '';
        const newVal = current.core[key] || '';
        if (oldVal !== newVal) {
            changes.push({category: 'Core', field: key, old: oldVal, new: newVal});
        }
    });
    
    // Compare app properties
    Object.keys({...originalMetadata.app, ...current.app}).forEach(key => {
        const oldVal = originalMetadata.app[key] || '';
        const newVal = current.app[key] || '';
        if (oldVal !== newVal) {
            changes.push({category: 'Application', field: key, old: oldVal, new: newVal});
        }
    });
    
    // Compare custom properties
    Object.keys({...originalMetadata.custom || {}, ...current.custom || {}}).forEach(key => {
        const oldVal = (originalMetadata.custom || {})[key] || '';
        const newVal = (current.custom || {})[key] || '';
        if (oldVal !== newVal) {
            changes.push({category: 'Custom', field: key, old: oldVal, new: newVal});
        }
    });
    
    if (changes.length === 0) {
        content.innerHTML = '<p class="text-center text-gray-500 dark:text-gray-400 py-8">No changes detected</p>';
    } else {
        changes.forEach(change => {
            const div = document.createElement('div');
            div.className = 'p-4 bg-gray-50 dark:bg-gray-700 rounded-lg border-l-4 border-indigo-500';
            div.innerHTML = `
                <div class="flex items-start justify-between mb-2">
                    <div>
                        <span class="font-semibold text-gray-800 dark:text-white">${change.category}</span>
                        <span class="text-gray-600 dark:text-gray-400 ml-2">•</span>
                        <span class="text-gray-700 dark:text-gray-300">${change.field}</span>
                    </div>
                </div>
                <div class="grid grid-cols-2 gap-4 mt-2">
                    <div>
                        <p class="text-xs text-gray-500 dark:text-gray-400 mb-1">Old Value:</p>
                        <p class="text-sm bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300 p-2 rounded">${change.old || '(empty)'}</p>
                    </div>
                    <div>
                        <p class="text-xs text-gray-500 dark:text-gray-400 mb-1">New Value:</p>
                        <p class="text-sm bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 p-2 rounded">${change.new || '(empty)'}</p>
                    </div>
                </div>
            `;
            content.appendChild(div);
        });
    }
    
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeChangePreview() {
    document.getElementById('changePreviewModal').classList.add('hidden');
    document.getElementById('changePreviewModal').classList.remove('flex');
}

// Templates
function showTemplates() {
    const modal = document.getElementById('templatesModal');
    const list = document.getElementById('templatesList');
    list.innerHTML = '';
    
    const templateKeys = Object.keys(templates);
    if (templateKeys.length === 0) {
        list.innerHTML = '<p class="text-center text-gray-500 dark:text-gray-400 py-8">No templates saved yet</p>';
    } else {
        templateKeys.forEach(name => {
            const div = document.createElement('div');
            div.className = 'flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-700 rounded-lg';
            div.innerHTML = `
                <span class="font-medium text-gray-800 dark:text-white">${name}</span>
                <div class="flex gap-2">
                    <button onclick="loadTemplate('${name}')" 
                            class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm transition-colors">
                        <i class="fas fa-download mr-1"></i>Load
                    </button>
                    <button onclick="deleteTemplate('${name}')" 
                            class="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm transition-colors">
                        <i class="fas fa-trash mr-1"></i>Delete
                    </button>
                </div>
            `;
            list.appendChild(div);
        });
    }
    
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeTemplates() {
    document.getElementById('templatesModal').classList.add('hidden');
    document.getElementById('templatesModal').classList.remove('flex');
}

function saveTemplate() {
    const name = document.getElementById('templateName').value.trim();
    if (!name) {
        showToast('Please enter a template name', 'warning');
        return;
    }
    
    const metadata = getCurrentMetadata();
    templates[name] = metadata;
    localStorage.setItem('metadataTemplates', JSON.stringify(templates));
    
    document.getElementById('templateName').value = '';
    showToast(`Template "${name}" saved`, 'success');
    showTemplates();
}

function loadTemplate(name) {
    if (!templates[name]) {
        showToast('Template not found', 'error');
        return;
    }
    
    if (!confirm(`Load template "${name}"? This will replace current values.`)) return;
    
    const template = templates[name];
    displayMetadata(template);
    showToast(`Template "${name}" loaded`, 'success');
    closeTemplates();
}

function deleteTemplate(name) {
    if (!confirm(`Delete template "${name}"?`)) return;
    
    delete templates[name];
    localStorage.setItem('metadataTemplates', JSON.stringify(templates));
    showToast(`Template "${name}" deleted`, 'info');
    showTemplates();
}

// Statistics
function showStatistics() {
    const modal = document.getElementById('statisticsModal');
    const content = document.getElementById('statisticsContent');
    
    const metadata = getCurrentMetadata();
    let filledCount = 0;
    let totalCount = 0;
    
    ['core', 'app', 'custom'].forEach(category => {
        Object.keys(metadata[category] || {}).forEach(key => {
            totalCount++;
            if (metadata[category][key]) filledCount++;
        });
    });
    
    const fillPercentage = totalCount > 0 ? Math.round((filledCount / totalCount) * 100) : 0;
    
    content.innerHTML = `
        <div class="grid grid-cols-2 gap-4">
            <div class="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                <div class="text-3xl font-bold text-blue-600 dark:text-blue-400">${filledCount}</div>
                <div class="text-sm text-gray-600 dark:text-gray-400">Filled Fields</div>
            </div>
            <div class="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <div class="text-3xl font-bold text-green-600 dark:text-green-400">${totalCount - filledCount}</div>
                <div class="text-sm text-gray-600 dark:text-gray-400">Empty Fields</div>
            </div>
            <div class="p-4 bg-purple-50 dark:bg-purple-900/20 rounded-lg col-span-2">
                <div class="text-3xl font-bold text-purple-600 dark:text-purple-400">${fillPercentage}%</div>
                <div class="text-sm text-gray-600 dark:text-gray-400">Completion Rate</div>
                <div class="mt-2 w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                    <div class="bg-purple-600 h-2 rounded-full transition-all" style="width: ${fillPercentage}%"></div>
                </div>
            </div>
        </div>
        <div class="mt-6 space-y-2">
            <h4 class="font-semibold text-gray-800 dark:text-white">Field Breakdown:</h4>
            <div class="space-y-1 text-sm">
                <div class="flex justify-between">
                    <span class="text-gray-600 dark:text-gray-400">Core Properties:</span>
                    <span class="font-medium">${Object.keys(metadata.core || {}).length}</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-gray-600 dark:text-gray-400">Application Properties:</span>
                    <span class="font-medium">${Object.keys(metadata.app || {}).length}</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-gray-600 dark:text-gray-400">Custom Properties:</span>
                    <span class="font-medium">${Object.keys(metadata.custom || {}).length}</span>
                </div>
            </div>
        </div>
    `;
    
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeStatistics() {
    document.getElementById('statisticsModal').classList.add('hidden');
    document.getElementById('statisticsModal').classList.remove('flex');
}

function getCurrentMetadata() {
    const metadata = {
        core: {},
        app: {},
        custom: {}
    };
    
    document.querySelectorAll('input[data-category]').forEach(input => {
        const category = input.dataset.category;
        const key = input.dataset.key;
        const value = input.value.trim();
        
        if (value) {
            metadata[category][key] = value;
        }
    });
    
    return metadata;
}

// History management for undo/redo
function saveToHistory() {
    const current = getCurrentMetadata();
    const historyStr = JSON.stringify(current);
    
    // Don't save if it's the same as the last entry
    if (historyStack.length > 0 && historyStack[historyIndex] === historyStr) {
        return;
    }
    
    // Remove any future history if we're not at the end
    if (historyIndex < historyStack.length - 1) {
        historyStack = historyStack.slice(0, historyIndex + 1);
    }
    
    historyStack.push(historyStr);
    historyIndex = historyStack.length - 1;
    
    // Limit history size
    if (historyStack.length > 50) {
        historyStack.shift();
        historyIndex--;
    }
}

function undo() {
    if (historyIndex > 0) {
        historyIndex--;
        const metadata = JSON.parse(historyStack[historyIndex]);
        displayMetadata(metadata);
        showToast('Undone', 'info', 1500);
    } else {
        showToast('Nothing to undo', 'warning', 1500);
    }
}

function redo() {
    if (historyIndex < historyStack.length - 1) {
        historyIndex++;
        const metadata = JSON.parse(historyStack[historyIndex]);
        displayMetadata(metadata);
        showToast('Redone', 'info', 1500);
    } else {
        showToast('Nothing to redo', 'warning', 1500);
    }
}

// Undo/redo keyboard shortcuts are handled in the main keydown listener above

// Auto-save functionality
let autoSaveTimeout = null;
function debounceAutoSave() {
    if (autoSaveTimeout) {
        clearTimeout(autoSaveTimeout);
    }
    autoSaveTimeout = setTimeout(() => {
        autoSaveDraft();
    }, 2000); // Auto-save after 2 seconds of inactivity
}

async function autoSaveDraft() {
    if (!currentSessionId) return;
    
    const metadata = getCurrentMetadata();
    
    try {
        const response = await fetch('/draft', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                session_id: currentSessionId,
                metadata: metadata
            })
        });
        
        if (response.ok) {
            lastSaveTime = new Date();
            updateAutoSaveIndicator(true);
        }
    } catch (error) {
        console.error('Auto-save failed:', error);
        updateAutoSaveIndicator(false);
    }
}

function updateAutoSaveIndicator(success) {
    const statusEl = document.getElementById('statusMessage');
    if (statusEl && lastSaveTime) {
        const timeStr = lastSaveTime.toLocaleTimeString();
        if (success) {
            statusEl.innerHTML = `<i class="fas fa-save text-green-500 mr-1"></i>Auto-saved at ${timeStr}`;
        } else {
            statusEl.innerHTML = `<i class="fas fa-exclamation-triangle text-yellow-500 mr-1"></i>Auto-save failed`;
        }
    }
}

async function loadDraft() {
    if (!currentSessionId) return null;
    
    try {
        const response = await fetch(`/draft/${currentSessionId}`);
        const data = await response.json();
        
        if (data.success && data.draft) {
            return data.draft.metadata;
        }
    } catch (error) {
        console.error('Failed to load draft:', error);
    }
    
    return null;
}

// Update file info display
function updateFileInfo(file) {
    const fileInfo = document.getElementById('fileInfo');
    if (file && fileInfo) {
        const size = formatFileSize(file.size);
        const date = new Date(file.lastModified).toLocaleDateString();
        fileInfo.innerHTML = `<i class="fas fa-info-circle mr-1"></i>${size} • Modified: ${date}`;
    }
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

// Update handleFile to store filename and show file info
async function handleFile(file) {
    if (!file.name.endsWith('.docx')) {
        showToast('Please select a .docx file', 'error');
        document.getElementById('uploadArea').classList.add('shake');
        setTimeout(() => {
            document.getElementById('uploadArea').classList.remove('shake');
        }, 500);
        return;
    }
    
    if (file.size > 16 * 1024 * 1024) {
        showToast('File size exceeds 16MB limit', 'error');
        return;
    }

    currentFileName = file.name;
    updateFileInfo(file);
    
    uploadArea.classList.add('hidden');
    uploadProgress.classList.remove('hidden');
    showToast('Uploading and processing file...', 'info');

    const formData = new FormData();
    formData.append('file', file);

    // Show upload progress
    const xhr = new XMLHttpRequest();
    let responseData = null;
    
    xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
            const percentComplete = (e.loaded / e.total) * 100;
            const progressText = uploadProgress.querySelector('p');
            if (progressText) {
                progressText.innerHTML = `<i class="fas fa-cog fa-spin mr-2"></i>Uploading... ${Math.round(percentComplete)}%`;
            }
        }
    });

    try {
        const response = await new Promise((resolve, reject) => {
            xhr.onload = () => {
                if (xhr.status === 200) {
                    try {
                        responseData = JSON.parse(xhr.responseText);
                        resolve({ ok: true, json: () => Promise.resolve(responseData) });
                    } catch (e) {
                        reject(new Error('Invalid response from server'));
                    }
                } else {
                    try {
                        const errorData = JSON.parse(xhr.responseText);
                        reject(new Error(errorData.error || 'Upload failed'));
                    } catch (e) {
                        reject(new Error(`Upload failed with status ${xhr.status}`));
                    }
                }
            };
            xhr.onerror = () => reject(new Error('Network error'));
            xhr.open('POST', '/upload');
            xhr.send(formData);
        });

        const data = responseData || await response.json();

        if (data.success) {
            currentSessionId = data.session_id;
            currentMetadata = data.metadata;
            originalMetadata = JSON.parse(JSON.stringify(data.metadata));
            
            document.getElementById('fileName').innerHTML = `<i class="fas fa-file-word text-indigo-600 dark:text-indigo-400"></i><span>${data.filename}</span>`;
            document.getElementById('fileStatus').innerHTML = '<i class="fas fa-check-circle text-green-500"></i> Ready to edit';
            
            // Check for draft
            const draft = await loadDraft();
            if (draft) {
                if (confirm('A draft was found. Would you like to restore it?')) {
                    displayMetadata(draft);
                    showToast('Draft restored', 'success');
                } else {
                    displayMetadata(data.metadata);
                }
            } else {
                displayMetadata(data.metadata);
            }
            
            // Initialize history
            historyStack = [JSON.stringify(getCurrentMetadata())];
            historyIndex = 0;
            
            uploadCard.classList.add('hidden');
            metadataEditor.classList.remove('hidden');
            showToast('File loaded successfully!', 'success');
            showStatus('File loaded successfully! You can now edit the metadata.', 'success');
            
            // Start auto-save
            startAutoSave();
        } else {
            throw new Error(data.error || 'Upload failed');
        }
    } catch (error) {
        showToast(`Error: ${error.message}`, 'error');
        showStatus(`Error: ${error.message}`, 'error');
        uploadArea.classList.remove('hidden');
        uploadProgress.classList.add('hidden');
    }
}

// Bulk Operations
function showBulkOperations() {
    document.getElementById('bulkOperationsModal').classList.remove('hidden');
    document.getElementById('bulkOperationsModal').classList.add('flex');
}

function closeBulkOperations() {
    document.getElementById('bulkOperationsModal').classList.add('hidden');
    document.getElementById('bulkOperationsModal').classList.remove('flex');
}

async function performSearchReplace() {
    const search = document.getElementById('bulkSearch').value;
    const replace = document.getElementById('bulkReplace').value;
    
    if (!search) {
        showToast('Please enter a search term', 'warning');
        return;
    }
    
    const categories = [];
    if (document.getElementById('bulkCore').checked) categories.push('core');
    if (document.getElementById('bulkApp').checked) categories.push('app');
    if (document.getElementById('bulkCustom').checked) categories.push('custom');
    
    if (categories.length === 0) {
        showToast('Please select at least one category', 'warning');
        return;
    }
    
    let replacedCount = 0;
    
    categories.forEach(category => {
        document.querySelectorAll(`input[data-category="${category}"]`).forEach(input => {
            if (input.value.includes(search)) {
                input.value = input.value.replace(new RegExp(search, 'g'), replace);
                input.dispatchEvent(new Event('input'));
                replacedCount++;
            }
        });
    });
    
    showToast(`Replaced ${replacedCount} occurrence(s)`, 'success');
    closeBulkOperations();
}

function performFillEmpty() {
    const field = document.getElementById('bulkField').value;
    const value = document.getElementById('bulkFillValue').value;
    
    if (!field || !value) {
        showToast('Please select a field and enter a value', 'warning');
        return;
    }
    
    let filledCount = 0;
    
    // Find all inputs for the selected field
    const inputs = document.querySelectorAll(`input[data-key="${field}"], input[id*="${field}"]`);
    inputs.forEach(input => {
        if (!input.value.trim()) {
            input.value = value;
            input.dispatchEvent(new Event('input'));
            filledCount++;
        }
    });
    
    showToast(`Filled ${filledCount} empty field(s)`, 'success');
    closeBulkOperations();
}

// Export Options
function showExportOptions() {
    document.getElementById('exportOptionsModal').classList.remove('hidden');
    document.getElementById('exportOptionsModal').classList.add('flex');
}

function closeExportOptions() {
    document.getElementById('exportOptionsModal').classList.add('hidden');
    document.getElementById('exportOptionsModal').classList.remove('flex');
}

function exportToCSV() {
    if (!currentSessionId) {
        showToast('No file loaded', 'warning');
        return;
    }
    
    window.location.href = `/export/csv/${currentSessionId}`;
    showToast('CSV export started', 'info');
    closeExportOptions();
}

function exportToXML() {
    if (!currentSessionId) {
        showToast('No file loaded', 'warning');
        return;
    }
    
    window.location.href = `/export/xml/${currentSessionId}`;
    showToast('XML export started', 'info');
    closeExportOptions();
}

// Field Grouping - Add collapsible sections
function toggleFieldGroup(groupId) {
    const group = document.getElementById(groupId);
    const icon = document.querySelector(`[data-group="${groupId}"] i`);
    
    if (group.classList.contains('hidden')) {
        group.classList.remove('hidden');
        if (icon) icon.className = 'fas fa-chevron-down';
    } else {
        group.classList.add('hidden');
        if (icon) icon.className = 'fas fa-chevron-right';
    }
}

// Keyboard Navigation Improvements
document.addEventListener('keydown', (e) => {
    // Tab navigation with Enter to edit
    if (e.key === 'Enter' && document.activeElement.tagName === 'LABEL') {
        const input = document.querySelector(`#${document.activeElement.getAttribute('for')}`);
        if (input) {
            input.focus();
            input.select();
        }
    }
    
    // Escape to close modals
    if (e.key === 'Escape') {
        const modals = ['bulkOperationsModal', 'exportOptionsModal', 'templatesModal', 'statisticsModal', 'changePreviewModal', 'shortcutsModal'];
        modals.forEach(modalId => {
            const modal = document.getElementById(modalId);
            if (modal && !modal.classList.contains('hidden')) {
                if (modalId === 'bulkOperationsModal') closeBulkOperations();
                else if (modalId === 'exportOptionsModal') closeExportOptions();
                else if (modalId === 'templatesModal') closeTemplates();
                else if (modalId === 'statisticsModal') closeStatistics();
                else if (modalId === 'changePreviewModal') closeChangePreview();
                else if (modalId === 'shortcutsModal') toggleShortcuts();
            }
        });
    }
});

// Initialize
showStatus('Ready to upload a document', 'info');
