'use client';

import React, { useEffect, useState } from 'react';
import { Check, MapPin, Plus, Save, Trash2 } from 'lucide-react';
import { AccountShell } from '@/components/AccountShell';
import { useStore } from '@/components/StoreContext';
import { SRI_LANKA_DISTRICTS } from '@/lib/catalog';
import {
  deleteCustomerAddress,
  saveCustomerAddress,
  updateCustomerProfile,
} from '@/lib/store-service';

export default function AccountProfilePage() {
  const { user, profile, addresses, refreshProfile, showToast } = useStore();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredDistrict, setPreferredDistrict] = useState('Colombo');
  const [savingProfile, setSavingProfile] = useState(false);

  // Address Form
  const [label, setLabel] = useState('Home');
  const [fullName, setFullName] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [savingAddress, setSavingAddress] = useState(false);

  useEffect(() => {
    if (!profile) return;
    queueMicrotask(() => {
      setDisplayName(profile.displayName || '');
      setPhone(profile.phone || '');
      setPreferredDistrict(
        profile.preferredDistrict && SRI_LANKA_DISTRICTS.includes(profile.preferredDistrict)
          ? profile.preferredDistrict
          : 'Colombo'
      );
      setFullName((prev) => prev || profile.displayName || '');
      setAddrPhone((prev) => prev || profile.phone || '');
    });
  }, [profile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      await updateCustomerProfile(user.uid, {
        displayName,
        phone,
        preferredDistrict,
      });
      await refreshProfile();
      showToast('Profile updated.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingAddress(true);
    try {
      const id = `addr_${Date.now()}`;
      await saveCustomerAddress(user.uid, {
        id,
        label,
        fullName,
        phone: addrPhone,
        district,
        city,
        addressLine,
        postalCode,
        isDefault,
      });
      setCity('');
      setAddressLine('');
      setPostalCode('');
      showToast('Sri Lankan delivery address saved.');
    } finally {
      setSavingAddress(false);
    }
  };

  const handleMakeDefault = async (addressId: string) => {
    if (!user) return;
    const target = addresses.find((a) => a.id === addressId);
    if (!target) return;
    await saveCustomerAddress(user.uid, {
      ...target,
      isDefault: true,
    });
    showToast(`Set "${target.label}" as default delivery address.`);
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!user) return;
    await deleteCustomerAddress(user.uid, addressId);
    showToast('Address removed.', 'info');
  };

  return (
    <AccountShell
      title="Profile & Sri Lankan Delivery Addresses"
      subtitle="Saved details automatically pre-fill your checkout form for faster islandwide ordering."
    >
      {/* Profile Details Card */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-4"
      >
        <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
          Personal Profile
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="prof-name"
              className="block text-xs font-bold text-[#171c18] mb-1"
            >
              Display Name *
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <div>
            <label
              htmlFor="prof-email"
              className="block text-xs font-bold text-[#171c18] mb-1"
            >
              Account Email (Verified)
            </label>
            <input
              id="prof-email"
              type="email"
              disabled
              value={profile?.email || user?.email || ''}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] bg-[#f5f7f5] text-sm text-[#717a6d]"
            />
          </div>
          <div>
            <label
              htmlFor="prof-phone"
              className="block text-xs font-bold text-[#171c18] mb-1"
            >
              Sri Lankan Mobile Number
            </label>
            <input
              id="prof-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+94 7X XXX XXXX"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <div>
            <label
              htmlFor="prof-district"
              className="block text-xs font-bold text-[#171c18] mb-1"
            >
              Preferred Delivery District
            </label>
            <select
              id="prof-district"
              value={preferredDistrict}
              onChange={(e) => setPreferredDistrict(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] bg-white text-sm focus:outline-none focus:border-[#1b5e20]"
            >
              {SRI_LANKA_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="px-5 py-2.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          <span>{savingProfile ? 'Saving...' : 'Save Profile Changes'}</span>
        </button>
      </form>

      {/* Saved Addresses List */}
      <div className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-4">
        <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
          Saved Addresses ({addresses.length})
        </h2>

        {addresses.length === 0 ? (
          <p className="text-xs text-[#4a554a]">
            No delivery addresses saved yet. Add one below for 1-click checkout pre-fill.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="p-4 rounded-xl border border-[#e2e8e2] bg-[#fafcfb] flex flex-col justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-[#171c18] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#1b5e20]" />
                      {addr.label}
                    </span>
                    {addr.isDefault && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20]">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-[#171c18]">{addr.fullName}</p>
                  <p className="text-[#4a554a] mt-0.5">{addr.addressLine}</p>
                  <p className="text-[#4a554a]">
                    {addr.city}, {addr.district} {addr.postalCode ? `• ${addr.postalCode}` : ''}
                  </p>
                  <p className="text-[#717a6d] mt-1">{addr.phone}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#e2e8e2]">
                  {!addr.isDefault ? (
                    <button
                      type="button"
                      onClick={() => void handleMakeDefault(addr.id)}
                      className="text-[11px] font-bold text-[#1b5e20] hover:underline inline-flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>Set Default</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#388e3c] font-semibold">Primary</span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteAddress(addr.id)}
                    className="text-[11px] font-semibold text-[#ba1a1a] hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Address Form */}
      <form
        onSubmit={handleAddAddress}
        className="bg-white border border-[#e2e8e2] rounded-2xl p-6 shadow-xs space-y-4"
      >
        <h2 className="text-base font-extrabold text-[#171c18] pb-3 border-b border-[#e2e8e2]">
          Add New Delivery Address
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="addr-label" className="block text-xs font-bold text-[#171c18] mb-1">
              Address Label *
            </label>
            <input
              id="addr-label"
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Home / Office"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <div>
            <label htmlFor="addr-name" className="block text-xs font-bold text-[#171c18] mb-1">
              Recipient Name *
            </label>
            <input
              id="addr-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <div>
            <label htmlFor="addr-phone" className="block text-xs font-bold text-[#171c18] mb-1">
              Contact Phone *
            </label>
            <input
              id="addr-phone"
              type="tel"
              required
              value={addrPhone}
              onChange={(e) => setAddrPhone(e.target.value)}
              placeholder="+94 7X XXX XXXX"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <div>
            <label htmlFor="addr-district" className="block text-xs font-bold text-[#171c18] mb-1">
              District *
            </label>
            <select
              id="addr-district"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] bg-white text-sm focus:outline-none focus:border-[#1b5e20]"
            >
              {SRI_LANKA_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="addr-city" className="block text-xs font-bold text-[#171c18] mb-1">
              City / Town *
            </label>
            <input
              id="addr-city"
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Nugegoda"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
          <div>
            <label htmlFor="addr-postal" className="block text-xs font-bold text-[#171c18] mb-1">
              Postal Code
            </label>
            <input
              id="addr-postal"
              type="text"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="e.g. 10250"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="addr-line" className="block text-xs font-bold text-[#171c18] mb-1">
            Street Address *
          </label>
          <input
            id="addr-line"
            type="text"
            required
            value={addressLine}
            onChange={(e) => setAddressLine(e.target.value)}
            placeholder="No. 18, Nawala Road"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#e2e8e2] text-sm focus:outline-none focus:border-[#1b5e20]"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#171c18] font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="accent-[#1b5e20]"
          />
          <span>Set as default checkout address</span>
        </label>

        <div>
          <button
            type="submit"
            disabled={savingAddress}
            className="px-5 py-2.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>{savingAddress ? 'Adding...' : 'Add Delivery Address'}</span>
          </button>
        </div>
      </form>
    </AccountShell>
  );
}
