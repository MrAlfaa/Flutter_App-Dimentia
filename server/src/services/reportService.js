const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { randomUUID } = require('crypto');
const {
  displaySeverityFromClinicalProbability,
  displaySeverityFromMriClass,
} = require('../utils/risk');

const reportsDir = path.resolve(process.cwd(), 'storage/reports');
fs.mkdirSync(reportsDir, { recursive: true });

function formatMetric(value, digits = 3) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return 'N/A';
  }
  return Number(value).toFixed(digits);
}

function formatDisplaySeverity(severity) {
  return severity?.displayText || 'N/A';
}

function generateReport({ patient, mriResult, clinicalForms, incidents, clinicalModelSummary = null }) {
  return new Promise((resolve, reject) => {
    const filename = `${Date.now()}-${randomUUID()}.pdf`;
    const filePath = path.join(reportsDir, filename);

    const doc = new PDFDocument({ margin: 40 });
    const stream = fs.createWriteStream(filePath);

    doc.pipe(stream);
    doc.fontSize(20).text('Dementia Monitoring Report', { align: 'center' });
    doc.moveDown();

    doc.fontSize(12).text(`Patient: ${patient.fullName}`);
    doc.text(`Generated: ${new Date().toISOString()}`);
    doc.moveDown();

    doc.fontSize(14).text('Latest MRI Result', { underline: true });
    if (mriResult) {
      const mriSeverity = displaySeverityFromMriClass(mriResult.classId);
      doc.fontSize(12).text(`Class: ${mriResult.classLabel} (ID ${mriResult.classId})`);
      doc.text(`Confidence: ${(mriResult.confidence * 100).toFixed(2)}%`);
      doc.text(`Severity: ${formatDisplaySeverity(mriSeverity)}`);

      try {
        if (fs.existsSync(mriResult.filePath)) {
          doc.moveDown();
          doc.image(mriResult.filePath, { fit: [250, 250], align: 'left' });
          doc.moveDown();
        }
      } catch (_error) {
        doc.text('MRI image preview unavailable for this file format.');
      }
    } else {
      doc.fontSize(12).text('No MRI result found.');
    }

    doc.moveDown();
    doc.fontSize(14).text('Clinical Trend (Last 10 Entries)', { underline: true });
    if (clinicalForms.length === 0) {
      doc.fontSize(12).text('No clinical entries found.');
    } else {
      clinicalForms.slice(0, 10).forEach((entry) => {
        const clinicalSeverity = displaySeverityFromClinicalProbability(entry.modelProbability);
        doc
          .fontSize(11)
          .text(
            `${new Date(entry.createdAt).toLocaleDateString()} | MMSE: ${entry.mmse} | Functional: ${entry.functionalAssessment} | Severity: ${formatDisplaySeverity(clinicalSeverity)} | Prob: ${entry.modelProbability.toFixed(2)}`
          );
      });
    }

    doc.moveDown();
    doc.fontSize(14).text('Out-of-Zone Incidents', { underline: true });
    if (incidents.length === 0) {
      doc.fontSize(12).text('No out-of-zone incidents found.');
    } else {
      incidents.slice(0, 20).forEach((incident) => {
        doc
          .fontSize(11)
          .text(`${new Date(incident.createdAt).toLocaleString()} | ${incident.message}`);
      });
    }

    doc.moveDown();
    doc.fontSize(14).text('Clinical Model Provenance', { underline: true });
    if (!clinicalModelSummary) {
      doc.fontSize(12).text('Model metrics metadata unavailable.');
    } else {
      doc
        .fontSize(11)
        .text(`Split: ${clinicalModelSummary.split || 'N/A'} | Seed: ${clinicalModelSummary.seed ?? 'N/A'}`);
      doc
        .text(
          `Test Accuracy: ${formatMetric(clinicalModelSummary.testAccuracy)} | Test F1: ${formatMetric(clinicalModelSummary.testF1)} | Test ROC-AUC: ${formatMetric(clinicalModelSummary.testRocAuc)}`
        );
      doc
        .text(
          `Validation ROC-AUC: ${formatMetric(clinicalModelSummary.validationRocAuc)} | Best F1 Threshold: ${formatMetric(clinicalModelSummary.validationBestF1Threshold)}`
        );
    }

    doc.end();

    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

module.exports = {
  formatDisplaySeverity,
  generateReport,
};
