import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import ContactDetailView from '../../components/contact/ContactDetailView';

export default function ContactDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  return <ContactDetailView contactId={Array.isArray(id) ? id[0] : id} />;
}
