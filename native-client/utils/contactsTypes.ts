import type { RelationshipStatus } from './syncMapping';

export type { RelationshipStatus };

import type { LocationValues } from './placeRecords';

export type NationalityValues = { countryCode: string; acquiredAt: string | null; note: string | null };

export interface Contact {
    contact_id: string;
    first_name: string;
    middle_name?: string;
    surname: string;
    status_id?: string;
    relationship_status?: RelationshipStatus | null;
    children_count?: number | null;
    [key: string]: any;
}

export interface ContactPhone {
    id: number;
    contact_id: string;
    phone: string;
    label?: string;
    /** 0 when the person no longer uses this number. */
    is_active?: number;
}

export interface ContactEmail {
    id: number;
    contact_id: string;
    email: string;
    label?: string;
}

export interface Relationship {
    id: number;
    related_contact_id: string;
    type_id: string;
    label: string;
    first_name: string;
    surname: string;
}

export interface RelationshipType {
    type_id: string;
    label: string;
}

export interface MaritalStatus {
    status_id: string;
    marital_status: string;
}

export interface ContactOrganization {
    id: number;
    contact_id: string;
    organization_id: string;
    organization_name: string;
    achievement: string;
    date?: string;
}

export interface IdentityCard {
    id: number;
    contact_id: string;
    doc_type: string;
    card_number: string;
    issue_date?: string;
    expiry_date?: string;
    /** ISO 3166 code (or OTHER) of the issuing country; empty when unknown. */
    country_code?: string | null;
}

export interface ContactKeyword {
    id: number;
    contact_id: string;
    keyword: string;
}

export interface ContactNote {
    id: number;
    contact_id: string;
    note: string;
}

export interface ContactUrl {
    id: number;
    contact_id: string;
    url: string;
    label?: string;
}

export interface ContactBankAccount {
    id: number;
    contact_id: string;
    bank_name?: string;
    account_number: string;
    account_type?: string;
    label?: string;
}

export interface ContactLocation {
    id: number;
    contact_id: string;
    location_type: string;
    address: string | null;
    city: string | null;
    region: string | null;
    country: string | null;
    postal_code: string | null;
    latitude: number | null;
    longitude: number | null;
}

export interface ContactNationality {
    id: number;
    contact_id: string;
    country_code: string;
    acquired_at: string | null;
    note: string | null;
}

export interface ContactPartnership {
    id: number;
    contact_id: string;
    partner_name: string;
    partner_contact_id: string | null;
    start_date: string | null;
    end_date: string | null;
    notes: string | null;
}

/** A current partnership whose start date falls in the month asked for. */
export interface PartnershipAnniversary {
    contact_id: string;
    first_name: string;
    surname: string;
    partner_name: string;
    start_date: string;
}

/** What the partnership form hands to add/update; dates are ISO or null. */
export interface PartnershipValues {
    name: string;
    partnerContactId: string | null;
    start: string | null;
    end: string | null;
    notes: string | null;
}

export interface ContactInput {
    first_name: string;
    middle_name?: string;
    surname: string;
    birthdate?: string;
    gender?: 'MALE' | 'FEMALE';
    status_id?: string;
    /** Real-life situation, independent of the legal `status_id`; null = unknown. */
    relationship_status?: RelationshipStatus | null;
    /** null = unknown; 0 means "no children". */
    children_count?: number | null;
    deceased?: boolean;
}

export interface ContactsContextType {
    contacts: Contact[];
    contactsLoading: boolean;
    fetchContacts: () => Promise<Contact[]>;
    createContact: (data: ContactInput) => Promise<Contact | null>;
    getContact: (id: string) => Promise<Contact | null>;
    getRelationships: (contactId: string) => Promise<Relationship[]>;
    addRelationship: (contactId: string, relatedContactId: string, typeId: string) => Promise<boolean>;
    removeRelationship: (id: number) => Promise<boolean>;
    getRelationshipTypes: () => Promise<RelationshipType[]>;
    getMaritalStatuses: () => Promise<MaritalStatus[]>;
    getIdentityCards: (contactId: string) => Promise<IdentityCard[]>;
    addIdentityCard: (contactId: string, docType: string, cardNumber: string, issueDate?: string, expiryDate?: string, countryCode?: string | null) => Promise<boolean>;
    updateIdentityCard: (id: number, docType: string, cardNumber: string, issueDate?: string, expiryDate?: string, countryCode?: string | null) => Promise<boolean>;
    deleteIdentityCard: (id: number) => Promise<boolean>;
    getContactOrganizations: (contactId: string) => Promise<ContactOrganization[]>;
    addContactOrganization: (contactId: string, orgName: string, achievement: string, date?: string) => Promise<boolean>;
    updateContactOrganization: (id: number, orgName: string, achievement: string, date?: string) => Promise<boolean>;
    removeContactOrganization: (id: number) => Promise<boolean>;
    searchOrganizations: (query: string) => Promise<{ organization_id: string; name: string }[]>;
    deleteContact: (id: string) => Promise<boolean>;
    updateContact: (id: string, data: ContactInput) => Promise<boolean>;
    getContactPhones: (contactId: string) => Promise<ContactPhone[]>;
    addContactPhone: (contactId: string, phone: string, label?: string, isActive?: boolean) => Promise<boolean>;
    updateContactPhone: (id: number, phone: string, label?: string, isActive?: boolean) => Promise<boolean>;
    removeContactPhone: (id: number) => Promise<boolean>;
    getContactEmails: (contactId: string) => Promise<ContactEmail[]>;
    addContactEmail: (contactId: string, email: string, label?: string) => Promise<boolean>;
    updateContactEmail: (id: number, email: string, label?: string) => Promise<boolean>;
    removeContactEmail: (id: number) => Promise<boolean>;
    getContactKeywords: (contactId: string) => Promise<ContactKeyword[]>;
    addContactKeyword: (contactId: string, keyword: string) => Promise<boolean>;
    removeContactKeyword: (id: number) => Promise<boolean>;
    getContactNotes: (contactId: string) => Promise<ContactNote[]>;
    addContactNote: (contactId: string, note: string) => Promise<boolean>;
    removeContactNote: (id: number) => Promise<boolean>;
    getContactUrls: (contactId: string) => Promise<ContactUrl[]>;
    addContactUrl: (contactId: string, url: string, label?: string) => Promise<boolean>;
    removeContactUrl: (id: number) => Promise<boolean>;
    getBankAccounts: (contactId: string) => Promise<ContactBankAccount[]>;
    addBankAccount: (contactId: string, accountNumber: string, bankName?: string, accountType?: string, label?: string) => Promise<boolean>;
    updateBankAccount: (id: number, accountNumber: string, bankName?: string, accountType?: string, label?: string) => Promise<boolean>;
    deleteBankAccount: (id: number) => Promise<boolean>;
    getLocations: (contactId: string) => Promise<ContactLocation[]>;
    addLocation: (contactId: string, value: LocationValues) => Promise<boolean>;
    updateLocation: (id: number, value: LocationValues) => Promise<boolean>;
    deleteLocation: (id: number) => Promise<boolean>;
    getPartnerships: (contactId: string) => Promise<ContactPartnership[]>;
    addPartnership: (contactId: string, value: PartnershipValues) => Promise<boolean>;
    updatePartnership: (id: number, value: PartnershipValues) => Promise<boolean>;
    getAnniversaries: (month: number) => Promise<PartnershipAnniversary[]>;
    deletePartnership: (id: number) => Promise<boolean>;
    getPartnerLinks: () => Promise<import('./contactList').PartnerLink[]>;
    getNationalities: (contactId: string) => Promise<ContactNationality[]>;
    addNationality: (contactId: string, value: NationalityValues) => Promise<boolean>;
    updateNationality: (id: number, value: NationalityValues) => Promise<boolean>;
    deleteNationality: (id: number) => Promise<boolean>;
    searchAchievements: (query: string) => Promise<string[]>;
    searchBanks: (query: string) => Promise<string[]>;
    searchAccountTypes: (query: string) => Promise<string[]>;
    importVcf: (content: string) => Promise<{ imported: number; skipped: number }>;
    searchContacts: (query: string) => Promise<Contact[]>;
    // Sincronización entre dispositivos
}
