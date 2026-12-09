<script>
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import { friendlyError } from '$lib/errors.js';
  import { A, api } from '$lib/api.svelte.js';
  import { t } from '$lib/i18n.svelte.js';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { invalidate } from '$lib/cache.svelte.js';
  import { Trash2 } from '@lucide/svelte';
  import RelatedSection from '$lib/components/RelatedSection.svelte';
  import Combobox from '$lib/components/Combobox.svelte';
  import { parseContactDate } from '$lib/date.js';
  import { DOCUMENT_TYPES, normalizeDocType } from '$lib/docTypes.js';
  import { COUNTRIES } from '$lib/countries.js';
  import { PHONE_LABELS, DEFAULT_PHONE_LABEL, normalizePhoneLabel } from '$lib/phoneLabels.js';
  import { validateDocument, ecCedulaProvince, MAX_CARD_NUMBER_LENGTH } from '$lib/docValidation.js';

  const NOTE_MAX_LENGTH = 500;
  const NOTE_MAX_COUNT = 10;

  let id = $derived($page.params.id);
  let selectedSection = $derived($page.url.searchParams.get('section') || $page.url.searchParams.get('add') || '');
  let editTitle = $derived(selectedSection ? ({ personal: 'Información personal', phone: 'Teléfonos', email: 'Correos', url: 'URLs', note: 'Notas', keyword: 'Palabras clave', card: 'Documentos de identidad', bank: 'Cuentas bancarias', relationship: 'Relaciones', partnership: 'Parejas', organization: 'Organizaciones', location: 'Ubicaciones', nationality: 'Nacionalidades' }[selectedSection] || selectedSection) : t('contactEdit'));
  let first_name = $state('');
  let middle_name = $state('');
  let surname = $state('');
  let birthdate = $state('');
  let gender = $state('');
   let marital_status = $state('');
   let deceased = $state(false);
  let relationship_status = $state('');
  let children_count = $state('');
  let maritalStatuses = $state([]);
  let availableOrgs = $state([]);
  let availableAchievements = $state([]);
  let availableContacts = $state([]);
  let relationshipTypes = $state([]);
  let phones = $state([]);
  let emails = $state([]);
  let urls = $state([]);
  let notes = $state([]);
  let keywords = $state([]);
  let cards = $state([]);
  let bankAccounts = $state([]);
  let relationships = $state([]);
  let organizations = $state([]);
  let locations = $state([]);
  let partnerships = $state([]);
  let nationalities = $state([]);
  let original = $state({ phones: [], emails: [], urls: [], notes: [], cards: [], bankAccounts: [], organizations: [], locations: [], keywords: [], relationships: [], nationalities: [], partnerships: [] });
  let error = $state('');
  let loadFailed = $state(false);
  // The form is only shown (and Save only enabled) once the contact has loaded, so an
  // early Save can never overwrite real data with empty fields.
  let ready = $state(false);
  let saving = $state(false);
  const documentTypes = DOCUMENT_TYPES;

  function documentTypeValue(type) {
    return normalizeDocType(type);
  }

  function extractFieldValue(item, key) {
    const raw = item?.[key];
    if (raw && typeof raw === 'object') return raw.Valid ? raw.String : '';
    return raw || '';
  }

  function dateInput(rawValue) {
    const date = parseContactDate(rawValue);
    return date ? [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-') : '';
  }

  function normalizeList(list, fields) {
    return (list || []).map(item => Object.fromEntries([
      ...Object.entries(item),
      ...fields.map(field => [field, extractFieldValue(item, field)])
    ]));
  }

  function removeAt(list, index) {
    list.splice(index, 1);
  }

  function normalizeText(text) {
    return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  }

  function addPhone() { phones = [...phones, { phone: '', label: DEFAULT_PHONE_LABEL, is_active: true, created_at: 0 }]; }
  function addEmail() { emails = [...emails, { email: '', label: '' }]; }
  function addUrl() { urls = [...urls, { url: '', label: '' }]; }
  function addNote() { if (notes.length >= NOTE_MAX_COUNT) return; notes = [...notes, { note: '' }]; }
  function addKeyword() { keywords = [...keywords, '']; }
  function addCard() { cards = [...cards, { doc_type: '', card_number: '', issue_date: '', expiry_date: '', country_code: '' }]; }
  function addBank() { bankAccounts = [...bankAccounts, { bank_name: '', account_number: '', account_type: '', label: '' }]; }
  function addRelationship() { relationships = [...relationships, { related_contact_id: '', type_id: '' }]; }
  function addOrganization() { organizations = [...organizations, { organization_id: '', organization_name: '', achievement: '', date: '' }]; }

  function onOrganizationNameChange(org, text) {
    const match = availableOrgs.find(o => normalizeText(o.name) === normalizeText(text));
    org.organization_id = match ? match.organization_id : '';
  }
  function addLocation() { locations = [...locations, { location_type: 'residence', address: '', city: '', region: '', country: '', postal_code: '', latitude: null, longitude: null }]; }
  function addPartnership() { partnerships = [...partnerships, { partner_name: '', partner_contact_id: '', start_date: '', end_date: '', notes: '' }]; }
  function addNationality() { nationalities = [...nationalities, { country_code: '', acquired_at: '', note: '' }]; }

  async function load() {
    if (!A.token) return goto('/login');
    error = '';
    loadFailed = false;
    ready = false;
    try {
      // Optional pickers load in parallel but never hold the form back.
      const orgsReq = api('/api/organizations').catch(() => []);
      const achievementsReq = api('/api/organizations/achievements').catch(() => []);
      const relTypesReq = api('/api/relationship-types').catch(() => []);
      const contactsReq = api('/api/contacts?limit=100').catch(() => ({ data: [] }));
      const [c, statuses] = await Promise.all([
        api(`/api/contacts/${id}`),
        api('/api/marital-statuses')
      ]);
      maritalStatuses = Array.isArray(statuses) ? statuses : (statuses?.statuses || []);
      first_name = c.first_name || ''; middle_name = c.middle_name || ''; surname = c.surname || '';
      birthdate = dateInput(c.birthdate);
      gender = c.gender || '';
       marital_status = c.status_id || '';
       deceased = c.deceased === true;
      relationship_status = c.relationship_status || '';
      children_count = c.children_count ?? '';
      phones = normalizeList(c.phones, ['phone', 'label', 'created_at', 'is_active']).map(phone => ({ ...phone, label: normalizePhoneLabel(phone.label), is_active: phone.is_active !== false }));
      emails = normalizeList(c.emails, ['email', 'label']);
      urls = normalizeList(c.urls, ['url', 'label']);
      notes = normalizeList(c.notes, ['note']);
      keywords = (c.keywords || []).map(k => typeof k === 'string' ? k : k.keyword || '');
      cards = normalizeList(c.identity_cards, ['doc_type', 'card_number', 'issue_date', 'expiry_date', 'country_code']).map(card => ({ ...card, doc_type: documentTypeValue(card.doc_type), issue_date: dateInput(card.issue_date), expiry_date: dateInput(card.expiry_date) }));
      bankAccounts = normalizeList(c.bank_accounts, ['bank_name', 'account_number', 'account_type', 'label']);
      relationships = normalizeList(c.relationships, ['related_contact_id', 'type_id']);
      organizations = normalizeList(c.organizations, ['organization_id', 'organization_name', 'achievement', 'date']).map(org => ({ ...org, date: dateInput(org.date) }));
      locations = normalizeList(c.locations, ['location_type', 'address', 'city', 'region', 'country', 'postal_code', 'latitude', 'longitude']);
      partnerships = normalizeList(c.partnerships, ['partner_name', 'partner_contact_id', 'start_date', 'end_date', 'notes']);
      nationalities = normalizeList(c.nationalities, ['country_code', 'acquired_at', 'note']).map(n => ({ ...n, acquired_at: dateInput(n.acquired_at) }));
      original = {
        phones: phones.map(x => x.phone_id).filter(Boolean), emails: emails.map(x => x.email_id).filter(Boolean),
        urls: urls.map(x => x.url_id).filter(Boolean), notes: notes.map(x => x.note_id).filter(Boolean),
        cards: cards.map(x => x.card_id).filter(Boolean), bankAccounts: bankAccounts.map(x => x.bank_account_id).filter(Boolean),
        organizations: organizations.map(x => x.organization_id).filter(Boolean), keywords: [...keywords],
        locations: locations.map(x => x.location_id).filter(Boolean), partnerships: partnerships.map(x => x.partnership_id).filter(Boolean), nationalities: nationalities.map(x => x.nationality_id).filter(Boolean),
        relationships: relationships.map(x => ({ related_contact_id: x.related_contact_id, type_id: x.type_id }))
      };

      const addSection = $page.url.searchParams.get('add');
      if (addSection === 'phone') addPhone();
      if (addSection === 'email') addEmail();
      if (addSection === 'url') addUrl();
      if (addSection === 'note') addNote();
      if (addSection === 'keyword') addKeyword();
      if (addSection === 'card') addCard();
      if (addSection === 'bank') addBank();
      if (addSection === 'relationship') addRelationship();
      if (addSection === 'organization') addOrganization();
      if (addSection === 'location') addLocation();
      if (addSection === 'partnership') addPartnership();
      if (addSection === 'nationality') addNationality();
      ready = true;

      orgsReq.then(orgs => { availableOrgs = Array.isArray(orgs) ? orgs : (orgs?.data || orgs?.organizations || []); });
      achievementsReq.then(list => { availableAchievements = Array.isArray(list) ? list : (list?.data || []); });
      relTypesReq.then(types => { relationshipTypes = Array.isArray(types) ? types : (types?.data || types?.types || []); });
      contactsReq.then(contactsData => {
        const contactsList = contactsData?.data || contactsData?.contacts || (Array.isArray(contactsData) ? contactsData : []);
        availableContacts = contactsList.filter(contact => contact.contact_id !== id).map(contact => ({
          id: contact.contact_id,
          label: [contact.first_name, contact.middle_name, contact.surname].filter(Boolean).join(' ') || contact.contact_id
        }));
      });
    } catch (e) {
      if (e.message === 'Invalid credentials') { goto('/login'); return; }
      error = friendlyError(e, t);
      loadFailed = true;
    }
  }

  onMount(load);

  async function saveCollection(items, oldIds, path, idKey) {
    const currentIds = items.map(item => item[idKey]).filter(Boolean);
    await Promise.all(oldIds.filter(itemId => !currentIds.includes(itemId)).map(itemId => api(`${path}/${itemId}`, { method: 'DELETE' })));
    await Promise.all(items.map(item => api(item[idKey] ? `${path}/${item[idKey]}` : path, { method: item[idKey] ? 'PUT' : 'POST', body: item })));
  }

  async function saveKeywords() {
    await Promise.all(original.keywords.filter(keyword => !keywords.includes(keyword)).map(keyword => api(`/api/contacts/${id}/keywords/${encodeURIComponent(keyword)}`, { method: 'DELETE' })));
    await Promise.all(keywords.filter(keyword => keyword.trim() && !original.keywords.includes(keyword)).map(keyword => api(`/api/contacts/${id}/keywords`, { method: 'POST', body: { keyword: keyword.trim() } })));
  }

  async function saveRelationships() {
    const toDelete = original.relationships.filter(rel => rel.related_contact_id && rel.type_id);
    const toCreate = relationships.filter(rel => rel.related_contact_id && rel.type_id);
    await Promise.all(toDelete.map(rel => api(`/api/contacts/${id}/relationships/${rel.related_contact_id}?typeId=${encodeURIComponent(rel.type_id)}`, { method: 'DELETE' })));
    await Promise.all(toCreate.map(rel => api(`/api/contacts/${id}/relationships`, { method: 'POST', body: rel })));
  }

  async function resolveOrganizations() {
    for (const org of organizations) {
      if (!org.organization_id && org.organization_name?.trim()) {
        const match = availableOrgs.find(o => normalizeText(o.name) === normalizeText(org.organization_name));
        if (match) {
          org.organization_id = match.organization_id;
        } else {
          const created = await api('/api/organizations', { method: 'POST', body: { name: org.organization_name.trim() } });
          const newId = created?.organization_id || created?.data?.organization_id;
          if (newId) {
            org.organization_id = newId;
            availableOrgs = [...availableOrgs, { organization_id: newId, name: org.organization_name.trim() }];
          }
        }
      }
    }
  }

  // Empty input means "unknown" (null); otherwise a whole number from 0 to 50, or undefined if invalid.
  function parseChildrenCount(value) {
    if (value === '' || value === null || value === undefined) return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= 50 ? n : undefined;
  }

  function collectSaveTasks() {
    const tasks = [];
    const shouldSave = (section) => !selectedSection || selectedSection === section;

    if (shouldSave('personal')) {
      tasks.push(api(`/api/contacts/${id}`, { method: 'PUT', body: { first_name, middle_name, surname, birthdate, gender, status_id: marital_status, deceased, relationship_status: relationship_status || null, children_count: parseChildrenCount(children_count) } }));
    }
    if (shouldSave('phone')) tasks.push(saveCollection(phones, original.phones, `/api/contacts/${id}/phones`, 'phone_id'));
    if (shouldSave('email')) tasks.push(saveCollection(emails, original.emails, `/api/contacts/${id}/emails`, 'email_id'));
    if (shouldSave('url')) tasks.push(saveCollection(urls, original.urls, `/api/contacts/${id}/urls`, 'url_id'));
    if (shouldSave('note')) tasks.push(saveCollection(notes, original.notes, `/api/contacts/${id}/notes`, 'note_id'));
    if (shouldSave('card')) tasks.push(saveCollection(cards, original.cards, `/api/contacts/${id}/cards`, 'card_id'));
    if (shouldSave('bank')) tasks.push(saveCollection(bankAccounts, original.bankAccounts, `/api/contacts/${id}/bank-accounts`, 'bank_account_id'));
    if (shouldSave('location')) tasks.push(saveCollection(locations, original.locations, `/api/contacts/${id}/locations`, 'location_id'));
    if (shouldSave('partnership')) tasks.push(saveCollection(partnerships, original.partnerships, `/api/contacts/${id}/partnerships`, 'partnership_id'));
    if (shouldSave('nationality')) tasks.push(saveCollection(nationalities, original.nationalities, `/api/contacts/${id}/nationalities`, 'nationality_id'));
    if (shouldSave('keyword')) tasks.push(saveKeywords());
    if (shouldSave('relationship')) tasks.push(saveRelationships());
    if (shouldSave('organization')) tasks.push(saveOrganizations());
    return tasks;
  }

  function saveOrganizations() {
    const currentOrgIds = organizations.filter(o => o.organization_id).map(o => o.organization_id);
    const toDelete = original.organizations.filter(oldId => !currentOrgIds.includes(oldId))
      .map(oldId => api(`/api/contacts/${id}/organizations/${oldId}`, { method: 'DELETE' }));
    const toUpsert = organizations.filter(o => o.organization_id)
      .map(org => {
        const isExisting = original.organizations.includes(org.organization_id);
        const path = isExisting ? `/api/contacts/${id}/organizations/${org.organization_id}` : `/api/contacts/${id}/organizations`;
        return api(path, { method: isExisting ? 'PUT' : 'POST', body: { organization_id: org.organization_id, achievement: org.achievement || '', date: org.date || '' } });
      });
    return Promise.all([...toDelete, ...toUpsert]);
  }

  // Only the partner section is validated when it is the one being edited or the whole form is saved.
  function checkPartnerships() {
    if (selectedSection && selectedSection !== 'partnership') return '';
    partnerships = partnerships.filter(p => p.partnership_id || p.partner_name?.trim() || p.start_date || p.end_date || p.notes?.trim());
    for (const p of partnerships) {
      if (!p.partner_name?.trim()) return t('partnershipNameRequired');
      if (p.start_date && p.end_date && p.end_date < p.start_date) return t('partnershipDateOrder');
    }
    return '';
  }

  async function save(e) {
    e.preventDefault();
    if (!ready) return;
    error = '';
    if (!first_name.trim() || !surname.trim()) {
      error = t('contactNamesRequired');
      return;
    }
    if (parseChildrenCount(children_count) === undefined) {
      error = t('contactChildrenInvalid');
      return;
    }
    const partnershipError = checkPartnerships();
    if (partnershipError) {
      error = partnershipError;
      return;
    }
    saving = true;
    try {
      await resolveOrganizations();
      await Promise.all(collectSaveTasks());
      invalidate('contacts');
      invalidate('birthdays');
      goto(`/contacts/${id}`);
    } catch (err) {
      // Some writes may have gone through before the failure.
      invalidate('contacts');
      invalidate('birthdays');
      error = friendlyError(err, t);
    } finally {
      saving = false;
    }
  }
</script>

<div class="new-contact-page animate-in">
  <div class="form-header"><button class="btn-ghost" onclick={() => goto(`/contacts/${id}`)}>{t('contactCancel')}</button><h1 class="form-title">{selectedSection ? `Editar ${editTitle}` : editTitle}</h1><button class="btn-ghost" onclick={save} disabled={saving || !ready}>{saving ? '...' : t('contactSave')}</button></div>
  {#if error}<ErrorNotice message={error} onretry={loadFailed ? load : undefined} />{/if}
  {#if !ready && !error}
    <div class="form-card" role="status" aria-busy="true" aria-label={t('contactLoading')}>
      {#each Array(5) as _}
        <div class="form-group">
          <span class="skeleton skeleton-line" style="width:35%;margin-bottom:8px"></span>
          <span class="skeleton" style="height:3rem;width:100%;border-radius:12px"></span>
        </div>
      {/each}
    </div>
  {/if}
  {#if ready}
  <form onsubmit={save}>
     {#if !selectedSection || selectedSection === 'personal'}
    <div class="form-card"><h2 class="form-section-title">Datos personales</h2><div class="form-group"><label class="form-label" for="first_name">{t('contactFirstName')} *</label><input id="first_name" class="input" bind:value={first_name} /></div><div class="form-group"><label class="form-label" for="middle_name">{t('contactMiddleName')}</label><input id="middle_name" class="input" bind:value={middle_name} /></div><div class="form-group"><label class="form-label" for="surname">{t('contactSurname')} *</label><input id="surname" class="input" bind:value={surname} /></div><div class="form-group"><label class="form-label" for="birthdate">{t('contactBirthdate')}</label><input id="birthdate" class="input" type="date" bind:value={birthdate} /></div><div class="form-group"><label class="form-label" for="gender">{t('contactGender')}</label><select id="gender" class="select" bind:value={gender}><option value="">{t('contactGenderUnspecified')}</option><option value="MALE">{t('contactGenderMale')}</option><option value="FEMALE">{t('contactGenderFemale')}</option></select></div><div class="form-group"><label class="form-label" for="marital_status">{t('contactMaritalStatus')}</label><select id="marital_status" class="select" bind:value={marital_status}><option value="">—</option>{#each maritalStatuses as status}<option value={status.status_id}>{status.marital_status}</option>{/each}</select></div><div class="form-group"><label class="form-label" for="relationship_status">{t('contactRelationshipStatus')}</label><select id="relationship_status" class="select" bind:value={relationship_status}><option value="">{t('contactRelationshipUnspecified')}</option><option value="SINGLE">{t('contactRelationshipSingle')}</option><option value="PARTNERED">{t('contactRelationshipPartnered')}</option><option value="COHABITING">{t('contactRelationshipCohabiting')}</option></select></div><div class="form-group"><label class="form-label" for="children_count">{t('contactChildren')}</label><input id="children_count" class="input" type="number" min="0" max="50" step="1" placeholder={t('contactChildrenUnspecified')} bind:value={children_count} /></div></div>
     <label class="deceased-toggle"><input type="checkbox" bind:checked={deceased} /> {t('contactDeceased')}</label>
     {/if}

    {#if !selectedSection || selectedSection === 'phone'}
    <RelatedSection title="Teléfonos" add={addPhone}>
      {#each phones as phone, i}<div class="related-item"><div class="related-row"><input class="input" placeholder="Teléfono" bind:value={phone.phone} /><select class="select" aria-label={t('phoneLabelField')} bind:value={phone.label}>{#if !phone.label}<option value="">{t('phoneLabelNone')}</option>{:else if !PHONE_LABELS.some(option => option.value === phone.label)}<option value={phone.label}>{phone.label}</option>{/if}{#each PHONE_LABELS as option}<option value={option.value}>{t(option.label)}</option>{/each}</select><button type="button" class="icon-button danger" aria-label="Eliminar teléfono" onclick={() => removeAt(phones, i)}><Trash2 size={16} /></button></div><label class="phone-status"><input type="checkbox" bind:checked={phone.is_active} /> {phone.is_active ? t('phoneInUse') : t('phoneNotInUse')}</label></div>{/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'email'}
    <RelatedSection title="Correos" add={addEmail}>
      {#each emails as email, i}<div class="related-item"><div class="related-row"><input class="input" type="email" placeholder="Correo" bind:value={email.email} /><input class="input" placeholder="Etiqueta" bind:value={email.label} /><button type="button" class="icon-button danger" aria-label="Eliminar correo" onclick={() => removeAt(emails, i)}><Trash2 size={16} /></button></div></div>{/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'url'}
    <RelatedSection title="URLs" add={addUrl}>
      {#each urls as url, i}<div class="related-item"><div class="related-row"><input class="input" placeholder="URL" bind:value={url.url} /><input class="input" placeholder="Etiqueta" bind:value={url.label} /><button type="button" class="icon-button danger" aria-label="Eliminar URL" onclick={() => removeAt(urls, i)}><Trash2 size={16} /></button></div></div>{/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'note'}
    <RelatedSection title="Notas" add={addNote} disabled={notes.length >= NOTE_MAX_COUNT} disabledHint={t('noteLimitReached')}>
      {#each notes as note, i}
        <div class="related-item">
          <div class="related-row">
            <textarea class="input" rows="2" placeholder="Nota" maxlength={NOTE_MAX_LENGTH} bind:value={note.note}></textarea>
            <button type="button" class="icon-button danger" aria-label="Eliminar nota" onclick={() => removeAt(notes, i)}><Trash2 size={16} /></button>
          </div>
          <div class="note-counter">{(note.note || '').length}/{NOTE_MAX_LENGTH} {t('noteCharCount')}</div>
        </div>
      {/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'keyword'}
    <RelatedSection title="Palabras clave" add={addKeyword}>
      {#each keywords as keyword, i}<div class="related-item"><div class="related-row"><input class="input" placeholder="Palabra clave" bind:value={keywords[i]} /><button type="button" class="icon-button danger" aria-label="Eliminar palabra clave" onclick={() => removeAt(keywords, i)}><Trash2 size={16} /></button></div></div>{/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'card'}
    <RelatedSection title="Documentos de identidad" add={addCard}>
      {#each cards as card, i}
        {@const isEcNationalId = card.country_code === 'EC' && card.doc_type === 'national_id'}
        {@const validation = validateDocument(card.country_code, card.doc_type, card.card_number)}
        {@const province = ecCedulaProvince(card.country_code, card.doc_type, card.card_number)}
        <div class="related-item">
          <div class="related-grid card-grid">
            <select class="select" aria-label={t('docTypeLabel')} bind:value={card.doc_type}>
              <option value="">{t('docTypeSelect')}</option>
              {#if card.doc_type && !documentTypes.some(type => type.value === card.doc_type)}<option value={card.doc_type}>{card.doc_type}</option>{/if}
              {#each documentTypes as type}<option value={type.value}>{t(type.label)}</option>{/each}
            </select>
            <select class="select" aria-label={t('docCountryLabel')} bind:value={card.country_code}>
              <option value="">{t('docCountrySelect')}</option>
              {#each COUNTRIES as c}<option value={c.value}>{t(c.label)}</option>{/each}
            </select>
            <input
              class="input"
              placeholder="Número"
              inputmode={isEcNationalId ? 'numeric' : 'text'}
              maxlength={isEcNationalId ? 10 : MAX_CARD_NUMBER_LENGTH}
              aria-invalid={card.card_number && !validation.valid ? 'true' : undefined}
              bind:value={card.card_number}
            />
            <div class="date-field">
              <label class="date-label">Emisión <span class="optional">(opcional)</span></label>
              <input class="input" type="date" bind:value={card.issue_date} aria-label="Fecha de emisión opcional" />
            </div>
            <div class="date-field">
              <label class="date-label">Vencimiento <span class="optional">(opcional)</span></label>
              <input class="input" type="date" bind:value={card.expiry_date} aria-label="Fecha de vencimiento opcional" />
            </div>
            <button type="button" class="icon-button danger" aria-label="Eliminar documento" onclick={() => removeAt(cards, i)}><Trash2 size={16} /></button>
          </div>
          {#if card.card_number && !validation.valid}
            <p class="doc-error">{t(validation.error)}</p>
          {/if}
          {#if province}
            <p class="doc-hint">{t('docEcProvince')}: {province}</p>
          {/if}
        </div>
      {/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'bank'}
    <RelatedSection title="Cuentas bancarias" add={addBank}>
      {#each bankAccounts as account, i}<div class="related-item"><div class="related-grid"><input class="input" placeholder="Banco" bind:value={account.bank_name} /><input class="input" placeholder="Número de cuenta" bind:value={account.account_number} /><input class="input" placeholder="Tipo" bind:value={account.account_type} /><input class="input" placeholder="Etiqueta" bind:value={account.label} /><button type="button" class="icon-button danger" aria-label="Eliminar cuenta" onclick={() => removeAt(bankAccounts, i)}><Trash2 size={16} /></button></div></div>{/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'relationship'}
    <RelatedSection title="Relaciones" add={addRelationship}>
      <p class="form-hint" style="margin:-4px 0 8px; color:var(--text2); font-size: 0.8125rem;">Selecciona el contacto y el tipo de relación (ej: Hermano, Padre).</p>
      {#each relationships as relation, i}
        <div class="related-item">
          <div class="related-grid">
            <select class="select" bind:value={relation.related_contact_id} aria-label="Contacto relacionado">
              <option value="">-- Selecciona contacto --</option>
              {#each availableContacts as contact}
                <option value={contact.id}>{contact.label}</option>
              {/each}
            </select>
            <select class="select" bind:value={relation.type_id} aria-label="Tipo de relación">
              <option value="">-- Tipo --</option>
              {#each relationshipTypes as rt}
                <option value={rt.type_id}>{rt.label}</option>
              {/each}
              {#if relationshipTypes.length === 0}
                <option value="padre">Padre</option><option value="madre">Madre</option><option value="hermano">Hermano</option><option value="hermana">Hermana</option><option value="hijo">Hijo</option><option value="hija">Hija</option>
              {/if}
            </select>
            <button type="button" class="icon-button danger" aria-label="Eliminar relación" onclick={() => removeAt(relationships, i)}><Trash2 size={16} /></button>
          </div>
          {#if relation.related_contact_id}
            <small style="color:var(--text2); font-size: 0.75rem;">{availableContacts.find(c => c.id === relation.related_contact_id)?.label || relation.related_contact_id}</small>
          {/if}
        </div>
      {/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'organization'}
    <RelatedSection title={t('contactOrganizations')} add={addOrganization}>
      <p class="form-hint" style="margin: -4px 0 8px; color: var(--text2); font-size: 0.8125rem;">{t('organizationHint')}</p>
      {#each organizations as organization, i}
        <div class="related-item org-item">
          <div class="org-grid">
            <Combobox
              id={`org-name-${i}`}
              label={t('organizationNameLabel')}
              placeholder={t('organizationNamePlaceholder')}
              options={availableOrgs.map(org => org.name)}
              bind:value={organization.organization_name}
              createLabel={(text) => `${t('comboboxCreate')} "${text}"`}
              maxlength={120}
              onchange={(text) => onOrganizationNameChange(organization, text)}
            />
            <Combobox
              id={`org-achievement-${i}`}
              label={t('organizationAchievementLabel')}
              placeholder={t('organizationAchievementPlaceholder')}
              options={availableAchievements}
              bind:value={organization.achievement}
              createLabel={(text) => `${t('comboboxCreate')} "${text}"`}
              maxlength={120}
            />
            <div class="date-field">
              <label class="date-label" for={`org-date-${i}`}>{t('organizationDateLabel')}</label>
              <input id={`org-date-${i}`} class="input" type="date" bind:value={organization.date} />
            </div>
            <button type="button" class="icon-button danger" aria-label="Eliminar organización" onclick={() => removeAt(organizations, i)}><Trash2 size={16} /></button>
          </div>
        </div>
      {/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'location'}
    <RelatedSection title={t('locationTitle')} add={addLocation}>
      {#each locations as location, i}<div class="related-item"><div class="related-grid location-grid"><select class="select" aria-label={t('locationTypeLabel')} bind:value={location.location_type}><option value="">{t('locationTypeSelect')}</option><option value="birth">{t('locationBirth')}</option><option value="residence">{t('locationResidence')}</option><option value="work">{t('locationWork')}</option><option value="other">{t('locationOther')}</option></select><input class="input" placeholder={t('locationAddress')} bind:value={location.address} /><input class="input" placeholder={t('locationCity')} bind:value={location.city} /><input class="input" placeholder={t('locationCountry')} bind:value={location.country} /><button type="button" class="icon-button danger" aria-label="Eliminar ubicación" onclick={() => removeAt(locations, i)}><Trash2 size={16} /></button></div><input class="input location-extra" placeholder={t('locationRegion')} bind:value={location.region} /><input class="input location-extra" placeholder={t('locationPostalCode')} bind:value={location.postal_code} /><div class="coordinates"><input class="input" type="number" step="any" min="-90" max="90" placeholder={t('locationLatitude')} bind:value={location.latitude} /><input class="input" type="number" step="any" min="-180" max="180" placeholder={t('locationLongitude')} bind:value={location.longitude} /></div></div>{/each}
    </RelatedSection>
    {/if}
    {#if !selectedSection || selectedSection === 'partnership'}
    <RelatedSection title={t('partnershipTitle')} add={addPartnership}>
      {#each partnerships as partner, i}
        <div class="related-item">
          <div class="partner-grid">
            <input class="input" placeholder={t('partnershipName')} aria-label={t('partnershipName')} bind:value={partner.partner_name} />
            <select class="select" aria-label={t('partnershipLinked')} bind:value={partner.partner_contact_id}>
              <option value="">{t('partnershipLinkedNone')}</option>
              {#each availableContacts as contact}<option value={contact.id}>{contact.label}</option>{/each}
            </select>
            <button type="button" class="icon-button danger" aria-label={t('partnershipRemove')} onclick={() => removeAt(partnerships, i)}><Trash2 size={16} /></button>
          </div>
          <div class="partner-dates">
            <label class="partner-date"><span>{t('partnershipStart')}</span><input class="input" type="date" bind:value={partner.start_date} /></label>
            <label class="partner-date"><span>{t('partnershipEnd')}</span><input class="input" type="date" min={partner.start_date || undefined} bind:value={partner.end_date} /><small>{t('partnershipEndHint')}</small></label>
          </div>
          <input class="input partner-notes" placeholder={t('partnershipNotes')} aria-label={t('partnershipNotes')} bind:value={partner.notes} />
        </div>
      {/each}
    </RelatedSection>
    {/if}

    {#if !selectedSection || selectedSection === 'nationality'}
    <RelatedSection title={t('nationalityTitle')} add={addNationality}>
      {#each nationalities as nat, i}
        <div class="related-item">
          <div class="nationality-grid">
            <select class="select" aria-label={t('nationalityCountry')} bind:value={nat.country_code}>
              <option value="">{t('nationalitySelect')}</option>
              {#each COUNTRIES as c}<option value={c.value}>{t(c.label)}</option>{/each}
            </select>
            <input class="input" type="date" aria-label={t('nationalityAcquired')} bind:value={nat.acquired_at} title={t('nationalityAcquired')} />
            <input class="input" placeholder={t('nationalityNote')} bind:value={nat.note} />
            <button type="button" class="icon-button danger" aria-label="Eliminar nacionalidad" onclick={() => removeAt(nationalities, i)}><Trash2 size={16} /></button>
          </div>
          {#if nat.country_code}<small class="form-hint">{nat.country_code}</small>{/if}
        </div>
      {/each}
    </RelatedSection>
    {/if}
  </form>
  {/if}
</div>

<style>
  .related-item {
    padding: 12px;
    background: var(--surface2);
    border: 1px solid var(--border);
    border-radius: 10px;
    min-width: 0;
    overflow: hidden;
  }

  /* The organization item hosts Combobox dropdowns, which are absolutely
     positioned and must not be clipped by the item's own overflow:hidden. */
  .related-item.org-item { overflow: visible; }

  .partner-grid { display: grid; grid-template-columns: 1fr 1fr auto; align-items: center; gap: 8px; }
  .partner-dates { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
  .partner-date { display: flex; flex-direction: column; gap: 4px; font-size: 0.8125rem; color: var(--text2); min-width: 0; }
  .partner-date small { font-size: 0.75rem; }
  .partner-grid .select, .partner-grid .input, .partner-date .input { min-width: 0; }
  .partner-notes { margin-top: 8px; }
  .related-row, .related-grid { display: grid; grid-template-columns: 1fr 1fr auto; align-items: center; gap: 8px; }
  .related-grid { grid-template-columns: repeat(4, 1fr) auto; }
  /* Mobile-first: cards stack in a single column until there's room for all 5 fields. */
  .card-grid { grid-template-columns: 1fr auto; gap: 10px; }
  .card-grid select, .card-grid > input { grid-column: 1 / -1; }
  .card-grid .date-field { grid-column: 1 / -1; }
  .nationality-grid { display: grid; gap: 8px; align-items: center; grid-template-columns: 1.2fr 1fr 1fr auto; }
  .nationality-grid .select, .nationality-grid .input, .related-grid .select, .related-grid .input { min-width: 0; }
  /* Mobile-first: organization fields stack in a single column, then move
     onto one row once there's room. */
  .org-grid { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: end; }
  .org-grid :global(.combobox), .org-grid .date-field { grid-column: 1 / -1; }
  .form-hint { color: var(--text2); font-size: 0.75rem; }
  .date-field { display: flex; flex-direction: column; gap: 4px; }
  .date-label { font-size: 0.75rem; color: var(--text2); line-height: 1; }
  .date-label .optional { font-weight: 400; opacity: 0.8; }
  textarea.input { resize: vertical; }
  .icon-button { display: grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: 8px; background: transparent; color: var(--text2); cursor: pointer; flex-shrink: 0; }
  .icon-button.danger:hover { color: var(--danger-text); background: color-mix(in srgb, var(--danger) 12%, transparent); }
   .phone-status { display: inline-flex; align-items: center; gap: 8px; margin-top: 10px; color: var(--text2); font-size: 0.875rem; cursor: pointer; }
  .phone-status input { width: 18px; height: 18px; accent-color: var(--accent); }
  .coordinates { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
  .note-counter { font-size: 0.75rem; color: var(--text2); text-align: right; margin-top: 4px; }
  .doc-error { color: var(--danger-text); font-size: 0.75rem; margin: 6px 0 0; }
  .doc-hint { color: var(--text2); font-size: 0.75rem; margin: 6px 0 0; }
  @media (min-width: 640px) {
    .org-grid { grid-template-columns: 1.3fr 1.2fr 1fr auto; }
    .org-grid :global(.combobox), .org-grid .date-field { grid-column: auto; }
  }
  /* Wide screens: type/country/number on the first row, dates on the second,
     so no field gets squeezed into a 5-column strip. */
  @media (min-width: 640px) {
    .card-grid { grid-template-columns: repeat(6, minmax(0, 1fr)) auto; align-items: end; }
    .card-grid select { grid-column: span 3; }
    .card-grid > input, .card-grid .date-field { grid-column: span 2; }
    .card-grid > .icon-button { grid-column: 7; grid-row: 1; }
  }
  @media (max-width: 900px) { .nationality-grid { grid-template-columns: 1fr 1fr auto; } }
  @media (max-width: 600px) {
    .partner-grid { grid-template-columns: 1fr auto; }
    .partner-grid .input:first-child { grid-column: 1 / -1; }
    .related-row, .related-grid { grid-template-columns: 1fr auto; }
    .related-row .input:first-child, .related-grid .input:first-child { grid-column: 1 / -1; }
    .coordinates { grid-template-columns: 1fr; }
    .nationality-grid { grid-template-columns: 1fr auto; }
    .nationality-grid > *:first-child { grid-column: 1 / -1; }
    .nationality-grid > input[type="date"] { grid-column: 1 / -1; }
    .related-item { padding: 10px; }
  }
</style>
