import { todayIso } from '../lib/format';
import { api } from './client';
import { saveBlob } from './documents.api';
import { apiErrorMessage, toast } from '../lib/toast';

export interface ExportTableInfo {
  name: string;
  rows: number;
}

export async function fetchExportTables(): Promise<ExportTableInfo[]> {
  const { data } = await api.get<ExportTableInfo[]>('/compliance/shop-export/tables');
  return data;
}

const stamp = () => todayIso();

/** Akışla gelen (zarfsız) dosyayı indirir. */
async function saveStream(path: string, filename: string): Promise<void> {
  try {
    const res = await api.get(path, { responseType: 'blob' });
    saveBlob(res.data as Blob, filename);
  } catch (e) {
    toast.error('Dışa aktarılamadı', apiErrorMessage(e));
  }
}

/** Zarflı JSON yanıtı dosya olarak kaydeder. */
async function saveJson(path: string, filename: string): Promise<void> {
  try {
    const { data } = await api.get<unknown>(path);
    saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
  } catch (e) {
    toast.error('Dışa aktarılamadı', apiErrorMessage(e));
  }
}

/** İşletmenin tüm verisi (JSON, akış). */
export const downloadShopJson = () => saveStream('/compliance/shop-export', `isletme-verisi-${stamp()}.json`);

/** Tek tablo (Excel'de açılan CSV). */
export const downloadShopTableCsv = (table: string) =>
  saveStream(`/compliance/shop-export?format=csv&table=${encodeURIComponent(table)}`, `${table}-${stamp()}.csv`);

/** KVKK erişim hakkı: bir müşterinin tüm verisi (JSON). */
export const downloadCustomerData = (id: string) => saveJson(`/customers/${id}/kvkk-export`, `musteri-verisi-${stamp()}.json`);

/** Kullanıcının kendi verisi (JSON). */
export const downloadMyData = () => saveJson('/legal/me/export', `verilerim-${stamp()}.json`);

/** KVKK: müşteriyi anonimleştirir (mali kayıtlar kalır). */
export async function anonymizeCustomer(id: string): Promise<void> {
  await api.post(`/customers/${id}/anonymize`);
}
