'use client';

import React, { use } from 'react';
import NewClientPage from '@/app/clients/new/page';

export default function EditClientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  return <NewClientPage editClientId={resolvedParams.id} />;
}

