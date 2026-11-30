'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiClient } from './api-client';

export interface BrandSettings {
  businessName: string;
  logo: string | null;
  currency: string;
}

interface BrandContextType {
  businessName: string;
  logo: string | null;
  currency: string;
  isLoading: boolean;
  setBrand: (info: { businessName?: string; logo?: string | null }) => void;
  refreshBrand: () => Promise<void>;
}

const DEFAULT_BRAND_NAME = 'Digital Cable Vision';

const BrandContext = createContext<BrandContextType>({
  businessName: DEFAULT_BRAND_NAME,
  logo: null,
  currency: 'INR',
  isLoading: false,
  setBrand: () => {},
  refreshBrand: async () => {},
});

export function BrandProvider({ children }: { children: React.ReactNode }) {
  const [businessName, setBusinessName] = useState<string>(DEFAULT_BRAND_NAME);
  const [logo, setLogo] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Initialize from localStorage immediately to prevent layout shift or visual flashing
  useEffect(() => {
    try {
      const cachedName = localStorage.getItem('cabledesk_brand_name');
      const cachedLogo = localStorage.getItem('cabledesk_brand_logo');
      if (cachedName && cachedName.trim()) {
        setBusinessName(cachedName.trim());
      }
      if (cachedLogo !== null) {
        setLogo(cachedLogo.trim() || null);
      }
    } catch {
      // Ignore localStorage read errors
    }
  }, []);

  const refreshBrand = useCallback(async () => {
    try {
      const res = await apiClient<{ businessName?: string; logo?: string }>('/api/v1/settings/brand');
      if (res.success && res.data) {
        const name = res.data.businessName?.trim() || DEFAULT_BRAND_NAME;
        const brandLogo = res.data.logo?.trim() || null;
        setBusinessName(name);
        setLogo(brandLogo);
        try {
          localStorage.setItem('cabledesk_brand_name', name);
          localStorage.setItem('cabledesk_brand_logo', brandLogo || '');
        } catch {
          // Ignore
        }
      }
    } catch {
      // Fallback silently if offline or during initial boot
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBrand();
  }, [refreshBrand]);

  // Listen for broadcasted brand updates
  useEffect(() => {
    const handleBrandEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ businessName?: string; logo?: string | null }>;
      if (customEvent.detail) {
        if (customEvent.detail.businessName !== undefined) {
          const name = customEvent.detail.businessName.trim() || DEFAULT_BRAND_NAME;
          setBusinessName(name);
        }
        if (customEvent.detail.logo !== undefined) {
          const brandLogo = customEvent.detail.logo ? customEvent.detail.logo.trim() : null;
          setLogo(brandLogo);
        }
      }
    };

    window.addEventListener('cabledesk:brand_updated', handleBrandEvent);
    return () => window.removeEventListener('cabledesk:brand_updated', handleBrandEvent);
  }, []);

  const setBrand = useCallback((info: { businessName?: string; logo?: string | null }) => {
    if (info.businessName !== undefined) {
      const name = info.businessName.trim() || DEFAULT_BRAND_NAME;
      setBusinessName(name);
      try {
        localStorage.setItem('cabledesk_brand_name', name);
      } catch {}
    }
    if (info.logo !== undefined) {
      const brandLogo = info.logo ? info.logo.trim() : null;
      setLogo(brandLogo);
      try {
        localStorage.setItem('cabledesk_brand_logo', brandLogo || '');
      } catch {}
    }

    // Dispatch custom event for immediate multi-view synchronization
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cabledesk:brand_updated', {
          detail: info,
        })
      );
    }
  }, []);

  return (
    <BrandContext.Provider
      value={{
        businessName,
        logo,
        currency: 'INR',
        isLoading,
        setBrand,
        refreshBrand,
      }}
    >
      {children}
    </BrandContext.Provider>
  );
}

export function useBrand(): BrandContextType {
  const context = useContext(BrandContext);
  if (!context) {
    throw new Error('useBrand must be used within a BrandProvider');
  }
  return context;
}
