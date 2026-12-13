export type JournalTemplateSide = 'debit' | 'credit';

export interface JournalTemplateItem {
  accountCode: string;
  side: JournalTemplateSide;
}

export interface BuiltinJournalTemplate {
  key: string;
  label: string;
  description: string;
  glosa: string;
  items: JournalTemplateItem[];
}

export const BUILTIN_JOURNAL_TEMPLATES: BuiltinJournalTemplate[] = [
  {
    key: 'deposito_banco',
    label: 'Depósito a Banco',
    description: 'Traspasa efectivo de Caja a la cuenta corriente bancaria.',
    glosa: 'Depósito de efectivo en cuenta corriente',
    items: [
      { accountCode: '1010102', side: 'debit' },
      { accountCode: '1010101', side: 'credit' },
    ],
  },
  {
    key: 'pago_patentes',
    label: 'Pago de Patentes',
    description: 'Registra el pago de la patente municipal contra el banco.',
    glosa: 'Pago de patente municipal',
    items: [
      { accountCode: '4010905', side: 'debit' },
      { accountCode: '1010102', side: 'credit' },
    ],
  },
];

export function builtinTemplateByKey(key: string | null | undefined): BuiltinJournalTemplate | null {
  if (!key) return null;
  return BUILTIN_JOURNAL_TEMPLATES.find((template) => template.key === key) ?? null;
}

export function missingTemplateAccounts(
  template: BuiltinJournalTemplate,
  accounts: ReadonlyArray<{ code: string }>,
): string[] {
  const codes = new Set(accounts.map((account) => String(account.code)));
  return [...new Set(template.items.map((item) => item.accountCode))]
    .filter((code) => !codes.has(code));
}
