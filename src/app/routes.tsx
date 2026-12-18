import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { AppShell } from './AppShell';
import { NotFoundPage } from '../features/home/NotFoundPage';
import { WelcomePage } from '../features/home/WelcomePage';
import { IngressManualPage } from '../features/ingress/IngressManualPage';
import { IngressImportPage } from '../features/ingress/IngressImportPage';
import { DocumentUploadPage } from '../features/ingress/DocumentUploadPage';
import { ImportPurchasesPage } from '../features/ingress/ImportPurchasesPage';
import { ImportPurchasesPreviewPage } from '../features/ingress/ImportPurchasesPreviewPage';
import { ImportPurchasesImportedPage } from '../features/ingress/ImportPurchasesImportedPage';
import { ImportSalesPage } from '../features/ingress/ImportSalesPage';
import { ImportSalesPreviewPage } from '../features/ingress/ImportSalesPreviewPage';
import { ImportSalesImportedPage } from '../features/ingress/ImportSalesImportedPage';
import { ImportJournalsPage } from '../features/ingress/ImportJournalsPage';
import { ImportJournalsPreviewPage } from '../features/ingress/ImportJournalsPreviewPage';
import { ImportJournalsImportedPage } from '../features/ingress/ImportJournalsImportedPage';
import { AnalyticsHubPage } from '../features/reports/AnalyticsHubPage';
import { BalanceContextPage } from '../features/reports/BalanceContextPage';
import { CashBookContextPage } from '../features/reports/CashBookContextPage';
import { CashBookPage } from '../features/reports/CashBookPage';
import { LedgerContextPage } from '../features/reports/LedgerContextPage';
import { NiifErrContextPage } from '../features/reports/NiifErrContextPage';
import { NiifErrMappingPage } from '../features/reports/NiifErrMappingPage';
import { NiifEsfContextPage } from '../features/reports/NiifEsfContextPage';
import { NiifEsfMappingPage } from '../features/reports/NiifEsfMappingPage';
import { NiifFinancialPositionPage } from '../features/reports/NiifFinancialPositionPage';
import { NiifIncomeStatementPage } from '../features/reports/NiifIncomeStatementPage';
import { FinancialRatiosContextPage } from '../features/reports/FinancialRatiosContextPage';
import { FinancialRatiosPage } from '../features/reports/FinancialRatiosPage';
import { SalesPurchasesBookPage } from '../features/reports/SalesPurchasesBookPage';
import { SystemConfigPage } from '../features/system/SystemConfigPage';
import { OtherTaxPatternsPage } from '../features/system/OtherTaxPatternsPage';
import { ExportPage } from '../features/system/ExportPage';
import { OwnersIndexPage } from '../features/owners/OwnersIndexPage';
import { OwnersShowPage } from '../features/owners/OwnersShowPage';
import { OwnersAccountsPage } from '../features/owners/OwnersAccountsPage';
import { DocumentCreatePage } from '../features/documents/DocumentCreatePage';
import { DocumentPendingPage } from '../features/documents/DocumentPendingPage';
import { DocumentBatchProcessedPage } from '../features/documents/DocumentBatchProcessedPage';
import { TaxBalancePage } from '../features/documents/TaxBalancePage';
import { DocumentQueryPage } from '../features/documents/DocumentQueryPage';
import { DocumentDetailPage } from '../features/documents/DocumentDetailPage';

import { AuditIndexPage } from '../features/accounting/AuditIndexPage';
import { SystemJournalsPage } from '../features/accounting/SystemJournalsPage';
import { JournalDetailPage } from '../features/accounting/JournalDetailPage';
import { JournalEditPage } from '../features/accounting/JournalEditPage';
import { ManualJournalCreatePage } from '../features/accounting/ManualJournalCreatePage';
import { ManualJournalCreatedPage } from '../features/accounting/ManualJournalCreatedPage';
import { ManualJournalEditPage } from '../features/accounting/ManualJournalEditPage';
import { QuickJournalsIndexPage } from '../features/accounting/QuickJournalsIndexPage';
import { QuickJournalIvaPage } from '../features/accounting/QuickJournalIvaPage';
import { QuickOpeningJournalPage } from '../features/accounting/QuickOpeningJournalPage';
import { JournalShortcutEditPage } from '../features/accounting/JournalShortcutEditPage';
import { PaymentsIndexPage } from '../features/accounting/PaymentsIndexPage';
import { PaymentsRegisteredPage } from '../features/accounting/PaymentsRegisteredPage';
import { LedgerPage } from '../features/accounting/LedgerPage';
import { TemplatesIndexPage } from '../features/masters/TemplatesIndexPage';
import { TemplatesEditPage } from '../features/masters/TemplatesEditPage';

function SystemJournalsRedirect({ to }: { to: string }) {
  const [searchParams] = useSearchParams();
  const query = searchParams.toString();
  return <Navigate replace to={query ? `${to}?${query}` : to} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<WelcomePage />} />
        <Route path="/ingress/manual" element={<IngressManualPage />} />
        <Route path="/ingress/import" element={<IngressImportPage />} />
        <Route path="/ingress/import/generic" element={<DocumentUploadPage />} />
        <Route path="/ingress/import/compras" element={<ImportPurchasesPage />} />
        <Route path="/ingress/import/compras/preview" element={<ImportPurchasesPreviewPage />} />
        <Route path="/ingress/import/compras/importado" element={<ImportPurchasesImportedPage />} />
        <Route path="/ingress/import/ventas" element={<ImportSalesPage />} />
        <Route path="/ingress/import/ventas/preview" element={<ImportSalesPreviewPage />} />
        <Route path="/ingress/import/ventas/importado" element={<ImportSalesImportedPage />} />
        <Route path="/ingress/import/asientos" element={<ImportJournalsPage />} />
        <Route path="/ingress/import/asientos/preview" element={<ImportJournalsPreviewPage />} />
        <Route path="/ingress/import/asientos/importado" element={<ImportJournalsImportedPage />} />
        <Route path="/reports/analytics" element={<AnalyticsHubPage />} />
        <Route path="/reports/balance-context" element={<BalanceContextPage />} />
        <Route path="/reports/ledger-context" element={<LedgerContextPage />} />
        <Route path="/reports/financial-position-niif/context" element={<NiifEsfContextPage />} />
        <Route path="/reports/financial-position-niif/mapping" element={<NiifEsfMappingPage />} />
        <Route path="/reports/financial-position-niif" element={<NiifFinancialPositionPage />} />
        <Route path="/reports/income-statement/context" element={<NiifErrContextPage />} />
        <Route path="/reports/income-statement/mapping" element={<NiifErrMappingPage />} />
        <Route path="/reports/income-statement" element={<NiifIncomeStatementPage />} />
        <Route path="/reports/financial-ratios/context" element={<FinancialRatiosContextPage />} />
        <Route path="/reports/financial-ratios" element={<FinancialRatiosPage />} />
        <Route path="/reports/journal-book/context" element={<SystemJournalsRedirect to="/accounting/system-journals" />} />
        <Route path="/reports/journal-book" element={<SystemJournalsRedirect to="/accounting/system-journals" />} />
        <Route path="/reports/journal-book/export-csv" element={<SystemJournalsRedirect to="/accounting/system-journals/export-csv" />} />
        <Route path="/reports/cash-book/context" element={<CashBookContextPage />} />
        <Route path="/reports/cash-book" element={<CashBookPage />} />
        <Route path="/reports/cash-book/export-csv" element={<ExportPage />} />
        <Route path="/system/config" element={<SystemConfigPage />} />
        <Route path="/system/config/other-taxes" element={<OtherTaxPatternsPage />} />
        <Route path="/system/database/export" element={<ExportPage />} />
        <Route path="/accounting/system-journals/export-csv" element={<ExportPage />} />
        <Route path="/vc-documents/balance-tributario/export-csv" element={<ExportPage />} />
        <Route path="/owners" element={<OwnersIndexPage />} />
        <Route path="/owners/:owner" element={<OwnersShowPage />} />
        <Route path="/owners/:owner/accounts" element={<OwnersAccountsPage />} />
        <Route path="/vc-documents/create" element={<DocumentCreatePage />} />
        <Route path="/vc-documents/pendientes" element={<DocumentPendingPage />} />
        <Route path="/vc-documents/contabilizados" element={<DocumentBatchProcessedPage />} />
        <Route path="/vc-documents/balance-tributario" element={<TaxBalancePage />} />
        <Route path="/accounting/documents/query" element={<DocumentQueryPage />} />
        <Route path="/accounting/documents/:id" element={<DocumentDetailPage />} />
        <Route path="/accounting/analytics" element={<SalesPurchasesBookPage />} />
        <Route path="/accounting/reports" element={<Navigate replace to="/reports/analytics" />} />
        <Route path="/accounting/reports/audit" element={<AuditIndexPage />} />
        <Route path="/accounting/audit" element={<AuditIndexPage />} />
        <Route path="/accounting/system-journals" element={<SystemJournalsPage />} />
        <Route path="/accounting/journals/:id/detail" element={<JournalDetailPage />} />
        <Route path="/accounting/journals/:id/edit" element={<JournalEditPage />} />
        <Route path="/accounting/manual-journals/create" element={<ManualJournalCreatePage />} />
        <Route path="/accounting/manual-journals/created" element={<ManualJournalCreatedPage />} />
        <Route path="/accounting/manual-journals/:id/edit" element={<ManualJournalEditPage />} />
        <Route path="/accounting/quick-journals" element={<QuickJournalsIndexPage />} />
        <Route path="/accounting/quick-journals/iva" element={<QuickJournalIvaPage />} />
        <Route path="/accounting/quick-journals/opening" element={<QuickOpeningJournalPage />} />
        <Route path="/accounting/quick-journals/custom/new" element={<JournalShortcutEditPage />} />
        <Route path="/accounting/quick-journals/custom/:id/edit" element={<JournalShortcutEditPage />} />
        <Route path="/accounting/payments" element={<PaymentsIndexPage />} />
        <Route path="/accounting/payments/registered" element={<PaymentsRegisteredPage />} />
        <Route path="/accounting/ledger" element={<LedgerPage />} />
        <Route path="/masters/account-templates" element={<TemplatesIndexPage />} />
        <Route path="/masters/account-templates/:accountTemplate/edit" element={<TemplatesEditPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
