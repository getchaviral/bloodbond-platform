import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import Footer from "../../components/Footer";
import api from "../../services/api";

function CollegeDirectory() {
  const [colleges, setColleges] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    name: "",
    state: "",
    city: "",
    address: "",
    website: "",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [actionId, setActionId] = useState("");

  const token = localStorage.getItem("token");
  const role = localStorage.getItem("role");
  const isUser = Boolean(token && role === "user");

  const loadColleges = useCallback(async (query = "") => {
    setLoading(true);
    setError("");
    try {
      const [collegeResponse, membershipResponse] = await Promise.all([
        api.get("/colleges", { params: { search: query } }),
        isUser ? api.get("/colleges/mine") : Promise.resolve({ data: { memberships: [] } }),
      ]);
      setColleges(collegeResponse.data.items);
      setMemberships(membershipResponse.data.memberships);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to load colleges");
    } finally {
      setLoading(false);
    }
  }, [isUser]);

  useEffect(() => {
    loadColleges();
  }, [loadColleges]);

  const submitCollege = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const response = await api.post("/colleges", form);
      setSuccess(response.data.message);
      setForm({ name: "", state: "", city: "", address: "", website: "" });
      await loadColleges(search);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to submit college");
    }
  };

  const requestMembership = async (collegeId) => {
    setActionId(collegeId);
    setError("");
    setSuccess("");
    try {
      const response = await api.post(`/colleges/${collegeId}/memberships`, {});
      setSuccess(response.data.message);
      await loadColleges(search);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to request membership");
    } finally {
      setActionId("");
    }
  };

  const membershipByCollege = new Map(
    memberships.map((membership) => [membership.college?._id, membership])
  );

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-gray-50 px-6 py-12">
        <div className="mx-auto max-w-6xl">
          <header className="mb-8 text-center">
            <h1 className="text-4xl font-bold">Colleges</h1>
            <p className="mt-2 text-gray-600">
              Find a verified college or submit one for review.
            </p>
          </header>

          {error && <div className="mb-5 rounded bg-red-100 p-3 text-red-700">{error}</div>}
          {success && <div className="mb-5 rounded bg-green-100 p-3 text-green-700">{success}</div>}

          {isUser ? (
            <section className="mb-10 rounded-xl bg-white p-6 shadow">
              <h2 className="mb-4 text-xl font-semibold">Register a college</h2>
              <p className="mb-4 text-sm text-gray-600">
                Submissions remain pending until a platform administrator reviews them.
              </p>
              <form onSubmit={submitCollege} className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <input
                  required
                  maxLength={180}
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="College name"
                  className="rounded-lg border px-4 py-2"
                />
                <input
                  required
                  maxLength={100}
                  value={form.state}
                  onChange={(event) => setForm({ ...form, state: event.target.value })}
                  placeholder="State"
                  className="rounded-lg border px-4 py-2"
                />
                <input
                  required
                  maxLength={100}
                  value={form.city}
                  onChange={(event) => setForm({ ...form, city: event.target.value })}
                  placeholder="City"
                  className="rounded-lg border px-4 py-2"
                />
                <input
                  maxLength={300}
                  type="url"
                  value={form.website}
                  onChange={(event) => setForm({ ...form, website: event.target.value })}
                  placeholder="Website (optional)"
                  className="rounded-lg border px-4 py-2"
                />
                <input
                  maxLength={500}
                  value={form.address}
                  onChange={(event) => setForm({ ...form, address: event.target.value })}
                  placeholder="Address (optional)"
                  className="rounded-lg border px-4 py-2 md:col-span-2"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-red-600 px-5 py-2 font-semibold text-white hover:bg-red-700 md:col-span-2"
                >
                  Submit for verification
                </button>
              </form>
            </section>
          ) : !token ? (
            <p className="mb-8 text-center text-gray-600">
              <Link to="/login" className="font-semibold text-red-600 hover:underline">
                Log in
              </Link>{" "}
              with a user account to request membership or submit a college.
            </p>
          ) : null}

          <section className="mb-5 flex flex-col gap-3 sm:flex-row">
            <form
              className="flex flex-1 gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                loadColleges(search);
              }}
            >
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                maxLength={100}
                placeholder="Search verified colleges"
                className="w-full rounded-lg border bg-white px-4 py-2"
              />
              <button className="rounded-lg border bg-white px-4 py-2">Search</button>
            </form>
            {isUser && (
              <Link
                to="/college"
                className="rounded-lg border bg-white px-4 py-2 text-center text-red-700"
              >
                My memberships
              </Link>
            )}
          </section>

          {loading ? (
            <p className="py-8 text-center text-gray-500">Loading colleges...</p>
          ) : colleges.length === 0 ? (
            <p className="py-8 text-center text-gray-500">No verified colleges found.</p>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {colleges.map((college) => {
                const membership = membershipByCollege.get(college._id);
                return (
                  <article key={college._id} className="rounded-xl bg-white p-6 shadow">
                    <h2 className="text-xl font-bold">{college.name}</h2>
                    <p className="mt-1 text-gray-600">
                      {college.city}, {college.state}
                    </p>
                    {college.address && <p className="mt-2 text-sm text-gray-500">{college.address}</p>}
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
                    {isUser && (
                      <div className="mt-5">
                        {membership && membership.status !== "rejected" ? (
                          <span className="text-sm text-gray-600">
                            Membership: {membership.status.replace("_", " ")}
                          </span>
                        ) : (
                          <button
                            disabled={actionId === college._id}
                            onClick={() => requestMembership(college._id)}
                            className="rounded-lg border border-red-600 px-4 py-2 text-red-700 hover:bg-red-50 disabled:opacity-60"
                          >
                            {actionId === college._id ? "Submitting..." : "Request student membership"}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

export default CollegeDirectory;
