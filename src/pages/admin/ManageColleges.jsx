import { useCallback, useEffect, useState } from "react";
import AdminNavbar from "../../components/AdminNavbar";
import api from "../../services/api";

function ManageColleges() {
  const [colleges, setColleges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [actionId, setActionId] = useState("");

  const loadColleges = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/colleges/admin", {
        params: { page: 1, limit: 100 },
      });
      setColleges(response.data.items);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to load colleges");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadColleges();
  }, [loadColleges]);

  const reviewCollege = async (collegeId, action) => {
    setActionId(collegeId);
    setError("");
    setSuccess("");
    try {
      const response = await api.post(`/colleges/${collegeId}/verification`, { action });
      setSuccess(response.data.message);
      await loadColleges();
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to update college verification");
    } finally {
      setActionId("");
    }
  };

  return (
    <>
      <AdminNavbar />
      <main className="min-h-screen bg-gray-50 px-6 py-12">
        <div className="mx-auto max-w-6xl">
          <h1 className="mb-6 text-3xl font-bold">College verification</h1>
          {error && <div className="mb-5 rounded bg-red-100 p-3 text-red-700">{error}</div>}
          {success && <div className="mb-5 rounded bg-green-100 p-3 text-green-700">{success}</div>}
          {loading ? (
            <p className="py-8 text-center text-gray-500">Loading colleges...</p>
          ) : colleges.length === 0 ? (
            <p className="rounded-xl bg-white p-8 text-center text-gray-500 shadow">
              No college submissions yet.
            </p>
          ) : (
            <div className="space-y-4">
              {colleges.map((college) => (
                <article key={college._id} className="rounded-xl bg-white p-6 shadow">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-bold">{college.name}</h2>
                      <p className="mt-1 text-gray-600">{college.city}, {college.state}</p>
                      {college.address && <p className="mt-1 text-sm text-gray-500">{college.address}</p>}
                      {college.website && (
                        <a
                          href={college.website}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-block text-sm text-red-600 hover:underline"
                        >
                          College website
                        </a>
                      )}
                      <p className="mt-3 text-sm text-gray-500">
                        Submitted by account {college.submittedBy}
                      </p>
                    </div>
                    <span className="rounded-full bg-gray-100 px-3 py-1 text-sm capitalize text-gray-700">
                      {college.status}
                    </span>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {college.status === "pending" && (
                      <>
                        <button
                          disabled={actionId === college._id}
                          onClick={() => reviewCollege(college._id, "approve")}
                          className="rounded bg-green-600 px-4 py-2 text-white disabled:opacity-60"
                        >
                          Verify and approve
                        </button>
                        <button
                          disabled={actionId === college._id}
                          onClick={() => reviewCollege(college._id, "reject")}
                          className="rounded border px-4 py-2 disabled:opacity-60"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {college.status === "verified" && (
                      <button
                        disabled={actionId === college._id}
                        onClick={() => reviewCollege(college._id, "suspend")}
                        className="rounded border border-red-600 px-4 py-2 text-red-700 disabled:opacity-60"
                      >
                        Suspend college
                      </button>
                    )}
                    {college.status === "suspended" && (
                      <button
                        disabled={actionId === college._id}
                        onClick={() => reviewCollege(college._id, "approve")}
                        className="rounded bg-green-600 px-4 py-2 text-white disabled:opacity-60"
                      >
                        Restore college
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
}

export default ManageColleges;
