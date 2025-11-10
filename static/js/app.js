let currentSessionId = null;
let currentMetadata = null;
let originalMetadata = null;
let isDarkMode = localStorage.getItem('darkMode') === 'true';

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
        { key: 'title', label: 'Document Title', icon: 'fa-heading' },
        { key: 'subject', label: 'Subject', icon: 'fa-bookmark' },
        { key: 'creator', label: 'Author / Creator', icon: 'fa-user' },
        { key: 'keywords', label: 'Keywords', icon: 'fa-tags' },
        { key: 'description', label: 'Description', icon: 'fa-align-left' },
        { key: 'lastModifiedBy', label: 'Last Modified By', icon: 'fa-user-edit' },
        { key: 'revision', label: 'Revision Number', icon: 'fa-code-branch' },
        { key: 'category', label: 'Category', icon: 'fa-folder' },
        { key: 'created', label: 'Created Date', icon: 'fa-calendar-plus' },
        { key: 'modified', label: 'Modified Date', icon: 'fa-calendar-check' }
    ];

    coreFieldsList.forEach(field => {
        const div = createField(field.key, field.label, metadata.core[field.key] || '', 'core', field.icon);
        coreFields.appendChild(div);
    });

    // App Properties
    const appFields = document.getElementById('appFields');
    appFields.innerHTML = '';
    
    const appFieldsList = [
        { key: 'Application', label: 'Application Name', icon: 'fa-desktop' },
        { key: 'AppVersion', label: 'Application Version', icon: 'fa-code' },
        { key: 'TotalTime', label: 'Total Editing Time (minutes)', icon: 'fa-clock', help: 'Enter time in minutes (e.g., 55 for 55 minutes)', validate: (v) => !isNaN(v) || v === '' },
        { key: 'Words', label: 'Word Count', icon: 'fa-font', validate: (v) => !isNaN(v) || v === '' },
        { key: 'Characters', label: 'Character Count', icon: 'fa-text-width', validate: (v) => !isNaN(v) || v === '' },
        { key: 'CharactersWithSpaces', label: 'Characters (with spaces)', icon: 'fa-text-height', validate: (v) => !isNaN(v) || v === '' },
        { key: 'Paragraphs', label: 'Paragraph Count', icon: 'fa-paragraph', validate: (v) => !isNaN(v) || v === '' },
        { key: 'Lines', label: 'Line Count', icon: 'fa-grip-lines', validate: (v) => !isNaN(v) || v === '' },
        { key: 'Pages', label: 'Page Count', icon: 'fa-file-alt', validate: (v) => !isNaN(v) || v === '' },
        { key: 'Company', label: 'Company Name', icon: 'fa-building' },
        { key: 'Manager', label: 'Manager Name', icon: 'fa-user-tie' },
        { key: 'HyperlinksChanged', label: 'Hyperlinks Changed', icon: 'fa-link' },
        { key: 'LinksUpToDate', label: 'Links Up To Date', icon: 'fa-sync' },
        { key: 'ScaleCrop', label: 'Scale Crop', icon: 'fa-crop' },
        { key: 'SharedDoc', label: 'Shared Document', icon: 'fa-share-alt' },
        { key: 'DocSecurity', label: 'Document Security', icon: 'fa-lock' }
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
    
    const labelEl = document.createElement('label');
    labelEl.className = 'block text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2';
    labelEl.innerHTML = `<i class="fas ${icon} text-indigo-600 dark:text-indigo-400"></i><span>${label}</span>`;
    labelEl.setAttribute('for', `${category}_${key}`);
    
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
    }
    
    input.addEventListener('input', () => {
        showStatus('Changes detected - remember to save your modifications!', 'warning');
        input.classList.remove('border-red-500');
    });
    
    input.addEventListener('focus', () => {
        input.classList.add('shadow-md', 'scale-[1.02]');
    });
    
    input.addEventListener('blur', () => {
        input.classList.remove('shadow-md', 'scale-[1.02]');
    });
    
    div.appendChild(labelEl);
    div.appendChild(input);
    
    if (helpText) {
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
    
    uploadCard.classList.remove('hidden');
    metadataEditor.classList.add('hidden');
    downloadSection.classList.add('hidden');
    uploadArea.classList.remove('hidden');
    uploadProgress.classList.add('hidden');
    fileInput.value = '';
    clearSearch();
    showStatus('Ready to upload a new document.', 'info');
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

// Update file info display
function updateFileInfo(file) {
    const fileInfo = document.getElementById('fileInfo');
    if (file && fileInfo) {
        const size = (file.size / 1024 / 1024).toFixed(2);
        const date = new Date(file.lastModified).toLocaleDateString();
        fileInfo.innerHTML = `<i class="fas fa-info-circle mr-1"></i>${size} MB • Modified: ${date}`;
    }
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

    try {
        const response = await fetch('/upload', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();

        if (data.success) {
            currentSessionId = data.session_id;
            currentMetadata = data.metadata;
            originalMetadata = JSON.parse(JSON.stringify(data.metadata));
            
            document.getElementById('fileName').innerHTML = `<i class="fas fa-file-word text-indigo-600 dark:text-indigo-400"></i><span>${data.filename}</span>`;
            document.getElementById('fileStatus').innerHTML = '<i class="fas fa-check-circle text-green-500"></i> Ready to edit';
            
            displayMetadata(data.metadata);
            
            uploadCard.classList.add('hidden');
            metadataEditor.classList.remove('hidden');
            showToast('File loaded successfully!', 'success');
            showStatus('File loaded successfully! You can now edit the metadata.', 'success');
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

// Initialize
showStatus('Ready to upload a document', 'info');
