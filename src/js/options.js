import { ConfigParser } from 'aesr-config';
import { nowEpochSeconds } from './lib/util.js';
import { loadConfigIni, saveConfigIni } from './lib/config_ini.js';
import { ColorPicker } from './lib/color_picker.js';
import { SessionMemory, StorageProvider } from './lib/storage_repository.js';
import { writeProfileSetToTable } from "./lib/profile_db.js";
import { remoteConnect, getRemoteConnectInfo, deleteRemoteConnectInfo } from './handlers/remote_connect.js';
import { reloadConfig } from './lib/reload-config.js';
import { describeSaveError } from './lib/save_error_message.js';

function elById(id) {
  return document.getElementById(id);
}

const brw = chrome || browser;
const sessionMemory = new SessionMemory(brw);

window.onload = function() {
  const syncStorageRepo = StorageProvider.getSyncRepository();
  let configStorageArea = 'sync';
  let colorPicker = new ColorPicker(document);

  elById('switchConfigHubButton').onclick = function() {
    updateRemoteFieldsState('disconnected');
  }
  elById('cancelConfigHubButton').onclick = function() {
    updateRemoteFieldsState('not_shown');
  }
  elById('connectConfigHubButton').onclick = function() {
    const subdomain = elById('configHubDomain').value;
    const clientId = elById('configHubClientId').value;
    remoteConnect(subdomain, clientId).catch(err => {
      updateMessage('remoteMsgSpan', err.message, 'warn');
    });
  }
  elById('disconnectConfigHubButton').onclick = function() {
    updateRemoteFieldsState('disconnected');
    deleteRemoteConnectInfo();
  }
  elById('reloadConfigHubButton').onclick = function() {
    getRemoteConnectInfo().then(rci => {
      if (rci && rci.subdomain && rci.clientId) {
        reloadConfig(rci).then(result => {
          if (result) {
            updateMessage('remoteMsgSpan', "Successfully reloaded config from Hub!");
          } else {
            updateMessage('remoteMsgSpan', `Failed to reload because the connection expired.`, 'warn');
            updateRemoteFieldsState('disconnected');
          }
        }).catch(e => {
          updateMessage('remoteMsgSpan', `Failed to reload because ${e.message}`, 'warn');
        });
      } else {
        updateMessage('remoteMsgSpan', `Failed to reload because the connection is broken.`, 'warn');
      }
    });
  }

  let selection = [];
  let textArea = elById('awsConfigTextArea');
  let savedText = '';
  let validateTimer = null;

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  elById('saveShortcut').textContent = isMac ? '\u2318S' : 'Ctrl+S';

  function isDirty() {
    return textArea.value !== savedText;
  }
  function refreshEditorState() {
    elById('dirtyIndicator').hidden = !isDirty();
    clearTimeout(validateTimer);
    validateTimer = setTimeout(() => validateConfiguration(textArea), 250);
  }
  textArea.addEventListener('input', refreshEditorState);
  window.addEventListener('beforeunload', evt => {
    if (isEditorVisible() && isDirty()) {
      evt.preventDefault();
      evt.returnValue = '';
    }
  });
  document.addEventListener('keydown', evt => {
    if ((evt.metaKey || evt.ctrlKey) && !evt.altKey && evt.key.toLowerCase() === 's') {
      evt.preventDefault();
      if (isEditorVisible()) elById('saveButton').click();
    }
  });
  textArea.onselect = function() {
    let str = this.value.substring(this.selectionStart, this.selectionEnd);
    let r = str.match(/^([0-9a-fA-F]{6})$/);
    if (r !== null) {
      colorPicker.setColor(r[1]);
      selection = [this.selectionStart, this.selectionEnd];
      colorPicker.onpick = function(newColor) {
        str = textArea.value;
        textArea.value = str.substring(0, selection[0]) + newColor + str.substring(selection[1]);
        refreshEditorState();
      }
    } else {
      selection = [];
      colorPicker.onpick = null;
    }
  }

  elById('saveButton').onclick = function() {
    const saveButton = this;
    if (saveButton.disabled) return;
    try {
      const area = elById('configStorageSyncRadioButton').checked ? 'sync' : 'local';
      const text = textArea.value;
      saveButton.disabled = true;
      saveConfiguration(text, area).then(() => {
        savedText = text;
        refreshEditorState();
        updateMessage('msgSpan', 'Configuration saved');
      })
      .catch(lastError => {
        updateMessage('msgSpan', describeSaveError(lastError), 'warn');
        if (typeof lastError.line === 'number') focusConfigTextArea(lastError.line);
      })
      .finally(() => {
        saveButton.disabled = false;
      });
    } catch (e) {
      saveButton.disabled = false;
      updateMessage('msgSpan', `Failed to save because ${e.message}`, 'warn');
    }
  }

  const booleanSettings = ['hidesAccountId', 'showOnlyMatchingRoles', 'autoAssumeLastRole'];
  for (let key of booleanSettings) {
    elById(`${key}CheckBox`).onchange = function() {
      syncStorageRepo.set({ [key]: this.checked });
    }
  }
  const autoTabGroupingCheckBox = elById('autoTabGroupingCheckBox');
  if (navigator.userAgent.includes('Firefox')) {
    autoTabGroupingCheckBox.disabled = true;
    const row = autoTabGroupingCheckBox.closest('.setting');
    row.classList.add('retired');
    row.title = 'This browser does not support tab groups.';
  }
  const signinEndpointInHereCheckBox = elById('signinEndpointInHereCheckBox');
  sessionMemory.get(['hasGoldenKey'])
  .then(({ hasGoldenKey }) => {
    if (hasGoldenKey) {
      autoTabGroupingCheckBox.onchange = function(evt) {
        if (this.checked) {
          brw.permissions.request({
            permissions: ['tabGroups'],
            origins: ["https://*.console.aws.amazon.com/*"],
          }, (granted) => {
            if (granted) {
              syncStorageRepo.set({ autoTabGrouping: 'AddTabGroup,LogoutOnRemove' });
            } else {
              this.checked = false;
            }
          });
        } else {
          syncStorageRepo.set({ autoTabGrouping: false });
        }
      }
      signinEndpointInHereCheckBox.onchange = function() {
        syncStorageRepo.set({ signinEndpointInHere: this.checked });
      }

      getRemoteConnectInfo().then(rci => {
        if (rci && rci.subdomain && rci.clientId) {
          elById('configHubDomain').value = rci.subdomain;
          elById('configHubClientId').value = rci.clientId;
          if (rci.refreshToken) {
            updateRemoteFieldsState('connected');
          } else {
            updateRemoteFieldsState('disconnected');
            updateMessage('remoteMsgSpan', "Please reconnect because your credentials have expired.", 'warn');
          }
        }
      });
    } else {
      autoTabGroupingCheckBox.disabled = true;
      signinEndpointInHereCheckBox.disabled = true;
      const schb = elById('switchConfigHubButton')
      schb.disabled = true;
      schb.title = 'Config Hub is available to supporters only';
    }
  });
  booleanSettings.push('autoTabGrouping');
  booleanSettings.push('signinEndpointInHere');

  elById('configSenderIdText').onchange = function() {
    syncStorageRepo.set({ configSenderId: this.value });
  }

  elById('configStorageSyncRadioButton').onchange = elById('configStorageLocalRadioButton').onchange = function(e) {
    if (this.value === 'sync') {
      // local to sync
      const localStorageRepo = StorageProvider.getLocalRepository();
      const now = nowEpochSeconds();
      loadConfigIni(localStorageRepo)
      .then(text => {
        if (text) {
          return saveConfigIni(syncStorageRepo, text)
        }
      })
      .then(() => {
        return Promise.all([
          syncStorageRepo.set({ configStorageArea: 'sync', profilesLastUpdated: now }),
          localStorageRepo.set({ profilesTableUpdated: now }),
        ])
      })
      .catch(err => {
        e.preventDefault();
        alert(err.message);
        elById('configStorageLocalRadioButton').checked = true;
      });
    } else {
      // sync to local
      syncStorageRepo.set({ configStorageArea: 'local' })
      .catch(err => {
        e.preventDefault();
        alert(err.message);
        elById('configStorageSyncRadioButton').checked = true;
      });
    }
  }

  elById('defaultVisualRadioButton').onchange = elById('lightVisualRadioButton').onchange = elById('darkVisualRadioButton').onchange = function() {
    const visualMode = this.value;
    syncStorageRepo.set({ visualMode });
    if (visualMode === 'dark' || (visualMode === 'default' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.body.classList.add('darkMode');
    } else {
      document.body.classList.remove('darkMode');
    }
  }

  syncStorageRepo.get(['configSenderId', 'configStorageArea', 'visualMode'].concat(booleanSettings))
  .then(data => {
    elById('configSenderIdText').value = data.configSenderId || '';
    for (let key of booleanSettings) {
      elById(`${key}CheckBox`).checked = Boolean(data[key]);
    }

    configStorageArea = data.configStorageArea || 'sync'
    switch (configStorageArea) {
      case 'sync':
        elById('configStorageSyncRadioButton').checked = true
        break;
      case 'local':
        elById('configStorageLocalRadioButton').checked = true
        break;
    }

    const visualMode = data.visualMode || 'default'
    elById(visualMode + 'VisualRadioButton').checked = true;
    if (visualMode === 'dark' || (visualMode === 'default' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.body.classList.add('darkMode');
    }

    loadConfigIni(StorageProvider.getRepositoryByKind(configStorageArea)).then(cfgText => {
      // Keep edits typed before storage finished loading.
      if (textArea.value === savedText) {
        textArea.value = cfgText || '';
      }
      savedText = cfgText || '';
      refreshEditorState();
    });
  });
}

async function saveConfiguration(text, storageArea) {
  const profileSet = ConfigParser.parseIni(text);

  const syncRepo = StorageProvider.getSyncRepository();
  const localRepo = StorageProvider.getLocalRepository();
  const now = nowEpochSeconds();

  await saveConfigIni(localRepo, text);
  if (storageArea === 'sync') {
    await saveConfigIni(syncRepo, text);
    await syncRepo.set({ profilesLastUpdated: now });
  }

  await writeProfileSetToTable(profileSet);
  await localRepo.set({ profilesTableUpdated: now });
}

function isEditorVisible() {
  return elById('standalonePanel').style.display !== 'none';
}

function validateConfiguration(textArea) {
  const status = elById('configStatus');
  status.replaceChildren();
  const text = textArea.value;
  if (text.trim() === '') {
    status.className = '';
    status.textContent = 'No profiles yet. See the examples for the format.';
    textArea.classList.remove('invalid');
    return;
  }
  try {
    const { singles = [], complexes = [] } = ConfigParser.parseIni(text);
    const targets = complexes.reduce((sum, c) => sum + (c.targets ? c.targets.length : 0), 0);
    const roles = singles.length + targets;
    const parts = [`${roles} ${roles === 1 ? 'role' : 'roles'}`];
    if (complexes.length) {
      parts.push(`${complexes.length} base ${complexes.length === 1 ? 'account' : 'accounts'}`);
    }
    status.className = 'ok';
    status.textContent = parts.join(' \u00b7 ');
    textArea.classList.remove('invalid');
  } catch (err) {
    status.className = 'error';
    textArea.classList.add('invalid');
    if (typeof err.line === 'number') {
      status.append(`Line ${err.line}: ${err.message} `);
      const goto = document.createElement('button');
      goto.type = 'button';
      goto.className = 'link';
      goto.textContent = 'Go to line';
      goto.onclick = () => focusConfigTextArea(err.line);
      status.append(goto);
    } else {
      status.textContent = err.message;
    }
  }
}

function updateMessage(elId, msg, cls = 'success') {
  const el = elById(elId);
  const span = document.createElement('span');
  span.className = cls;
  span.textContent = msg;
  const child = el.firstChild;
  if (child) {
    el.replaceChild(span, child);
  } else {
    el.appendChild(span);
  }

  if (cls === 'success') {
    setTimeout(() => {
      span.remove();
    }, 2500);
  }
}

function updateRemoteFieldsState(state) {
  if (state === 'connected') {
    elById('configHubPanel').style.display = 'block';
    elById('standalonePanel').style.display = 'none';
    elById('configHubDomain').disabled = true;
    elById('configHubClientId').disabled = true;
    elById('cancelConfigHubButton').style.display = 'none';
    elById('connectConfigHubButton').style.display = 'none';
    elById('disconnectConfigHubButton').style.display = 'inline-block';
    elById('reloadConfigHubButton').style.display = 'inline-block';
  } else if (state === 'disconnected') {
    elById('configHubPanel').style.display = 'block';
    elById('standalonePanel').style.display = 'none';
    elById('configHubDomain').disabled = false;
    elById('configHubClientId').disabled = false;
    elById('cancelConfigHubButton').style.display = 'inline-block';
    elById('connectConfigHubButton').style.display = 'inline-block';
    elById('disconnectConfigHubButton').style.display = 'none';
    elById('reloadConfigHubButton').style.display = 'none';
  } else { // not shown
    elById('standalonePanel').style.display = 'block';
    elById('configHubPanel').style.display = 'none';
  }
}

function focusConfigTextArea(ln) {
  const ta = elById('awsConfigTextArea');
  const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 16;
  ta.scrollTop = ln < 10 ? 0 : lineHeight * (ln - 10);
  const lines = ta.value.split('\n');
  if (ln === 1) {
    ta.setSelectionRange(0, lines[0].length + 1);
    ta.focus();
    return;
  }
  ln--;
  const start = lines.slice(0, ln).join('\n').length + 1;
  const end = start + lines[ln].length;
  ta.setSelectionRange(start, end);
  ta.focus();
}
