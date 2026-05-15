import { useState } from "react";

function AcademicSettings() {
  const [selectedQuarter, setSelectedQuarter] = useState("1st Quarter");
  const [currentQuarter, setCurrentQuarter] = useState("1st Quarter");
  const [showModal, setShowModal] = useState(false);
  const [showToast, setShowToast] = useState(false);

  const handleConfirm = () => {
    setCurrentQuarter(selectedQuarter);
    setShowModal(false);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  return (
    <>
      {/* CSS */}
      <style>{`
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }

        body {
          background: #efefef;
          font-family: Arial, sans-serif;
        }

        /* PAGE */
        .academic-page {
          width: 100%;
          min-height: 100vh;
        }

        /* TOPBAR */
        .topbar {
          width: 100%;
          height: 28px;
          background: #1b5e20;
        }

        /* MAIN CONTAINER */
        .academic-container {
          width: 92%;
          margin: 40px auto;
          border: 1px solid #666;
          border-radius: 8px;
          background: #f4f4f4;
          padding: 30px;
          min-height: 80vh;
        }

        /* TITLE */
        .academic-title {
          font-size: 22px;
          font-weight: bold;
          color: #222;
          margin-bottom: 35px;
        }

        /* INNER CARD */
        .academic-card {
          width: 78%;
          margin: auto;
          background: #ececec;
          border-radius: 8px;
          padding: 60px 80px;
          min-height: 500px;
          position: relative;
        }

        /* DESCRIPTION */
        .academic-description {
          text-align: center;
          color: #666;
          font-size: 15px;
          width: 70%;
          margin: auto;
          margin-bottom: 70px;
          line-height: 1.5;
        }

        /* INPUT GROUP */
        .input-group {
          width: 85%;
          margin: auto;
          margin-bottom: 30px;
        }

        .input-group label {
          display: block;
          font-size: 14px;
          color: #555;
          margin-bottom: 8px;
        }

        /* CURRENT PERIOD */
        .current-period {
          width: 100%;
          height: 45px;
          border: 1px solid #aaa;
          background: #f7f7f7;
          display: flex;
          align-items: center;
          padding: 0 15px;
          color: #555;
          box-shadow: inset 0 1px 3px rgba(0,0,0,0.15);
        }

        /* SELECT */
        .quarter-select {
          width: 100%;
          height: 45px;
          border: 1px solid #aaa;
          background: #f7f7f7;
          padding: 0 15px;
          font-size: 14px;
          color: #555;
          outline: none;
          cursor: pointer;
          box-shadow: inset 0 1px 3px rgba(0,0,0,0.15);
        }

        /* BUTTON WRAPPER */
        .button-wrapper {
          width: 85%;
          margin: auto;
          display: flex;
          justify-content: flex-end;
          margin-top: 120px;
        }

        /* BUTTON */
        .save-btn {
          background: #5ca870;
          border: none;
          padding: 10px 22px;
          border-radius: 8px;
          color: #111;
          font-weight: bold;
          cursor: pointer;
          transition: 0.2s;
        }

        .save-btn:hover {
          background: #4f9963;
        }

        .modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }

        .modal {
          width: 420px;
          max-width: 90%;
          background: #fff;
          border-radius: 16px;
          padding: 32px 30px;
          box-shadow: 0 20px 60px rgba(0,0,0,0.18);
        }

        .modal h2 {
          margin: 0 0 14px;
          font-size: 22px;
          color: #111;
          text-align: center;
        }

        .modal p {
          margin: 0 0 24px;
          color: #444;
          line-height: 1.6;
          text-align: center;
          font-size: 15px;
        }

        .modal-buttons {
          display: flex;
          gap: 12px;
        }

        .modal-btn-cancel,
        .modal-btn-confirm {
          flex: 1;
          padding: 10px 0;
          border-radius: 10px;
          font-size: 14px;
          cursor: pointer;
          border: none;
        }

        .modal-btn-cancel {
          background: #ececec;
          color: #333;
        }

        .modal-btn-confirm {
          background: #3b82f6;
          color: white;
        }

        .toast {
          position: fixed;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%);
          background: #1b5e20;
          color: white;
          padding: 12px 22px;
          border-radius: 999px;
          box-shadow: 0 10px 30px rgba(0,0,0,0.18);
          z-index: 1100;
        }
      `}</style>

      {/* PAGE */}
      <div className="academic-page">

        {/* TOPBAR */}
        <div className="topbar"></div>

        {/* MAIN CONTAINER */}
        <div className="academic-container">

          {/* TITLE */}
          <h1 className="academic-title">
            Academic Period Settings
          </h1>

          {/* INNER CARD */}
          <div className="academic-card">

            {/* DESCRIPTION */}
            <p className="academic-description">
              Manage the current academic period (quarter) used for
              recording and generating student violation reports.
            </p>

            {/* CURRENT PERIOD */}
            <div className="input-group">
              <label>Current Period:</label>

              <div className="current-period">{currentQuarter}</div>
            </div>

            {/* SELECT */}
            <div className="input-group">
              <label>Select Active Period</label>

              <select
                value={selectedQuarter}
                onChange={(e) => setSelectedQuarter(e.target.value)}
                className="quarter-select"
              >
                <option>1st Quarter</option>
                <option>2nd Quarter</option>
                <option>3rd Quarter</option>
                <option>4th Quarter</option>
              </select>
            </div>

            {/* BUTTON */}
            <div className="button-wrapper">
              <button className="save-btn" onClick={() => setShowModal(true)}>
                Save Changes
              </button>
            </div>

          </div>
        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Confirm Change</h2>
            <p>
              Are you sure you want to change the current academic period to <strong>{selectedQuarter}</strong>?
            </p>
            <div className="modal-buttons">
              <button className="modal-btn-cancel" onClick={() => setShowModal(false)}>
                Cancel
              </button>
              <button className="modal-btn-confirm" onClick={handleConfirm}>
                Yes, Change
              </button>
            </div>
          </div>
        </div>
      )}

      {showToast && <div className="toast">Current period updated to {currentQuarter}.</div>}
    </>
  );
}

export default AcademicSettings;