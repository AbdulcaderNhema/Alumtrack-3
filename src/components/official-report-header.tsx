type OfficialReportHeaderProps = {
  title: string;
};

/** Borderless official letterhead shared by printable reports. */
export function OfficialReportHeader({ title }: OfficialReportHeaderProps) {
  const dateGenerated = new Date().toLocaleString("en-PH");

  return (
    <table className="official-report-header print-only print-page-header" role="presentation">
      <tbody>
        <tr>
          <td className="official-report-cell official-report-cell-logo">
            <span className="official-report-logo orange-circle">
              <img src="/assets/msu-logo.png" alt="MINDANAO STATE UNIVERSITY - MAIN CAMPUS Logo" />
            </span>
          </td>
          <td className="official-report-cell official-report-cell-center">
            <p className="official-report-school">MINDANAO STATE UNIVERSITY - MAIN CAMPUS</p>
            <p className="official-report-office">Office of Alumni Relations and Career Center (OARCC)</p>
            <p className="official-report-title">{title}</p>
            <p className="official-report-date">Date generated: {dateGenerated}</p>
          </td>
          <td className="official-report-cell official-report-cell-logo">
            <span className="official-report-logo violet-circle">
              <img
                src="/assets/oarcc-logo.png"
                alt="Office of Alumni Relations and Career Center (OARCC) Logo"
              />
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
