import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import api from "../../services/api";

function CollegeDashboard() {
  const { collegeId } = useParams();
  const [memberships, setMemberships] = useState([]);
  const [college, setCollege] = useState(null);
  const [profileForm, setProfileForm] = useState({
    name: "",
    state: "",
    city: "",
    address: "",
    website: "",
  });
  const [pending, setPending] = useState([]);
  const [approved, setApproved] = useState([]);
  const [suspended, setSuspended] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionId, setActionId] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (!collegeId) {
        const response = await api.get("/colleges/mine");
        setMemberships(response.data.memberships);
        return;
      }

      const [collegeResponse, pendingResponse, approvedResponse, suspendedResponse] = await Promise.all([
        api.get(`/colleges/${collegeId}`),
        api.get(`/colleges/${collegeId}/memberships`, {
          params: { status: "pending", limit: 100 },
        }),
        api.get(`/colleges/${collegeId}/memberships`, {
          params: { status: "approved", limit: 100 },
        }),
        api.get(`/colleges/${collegeId}/memberships`, {
          params: { status: "suspended", limit: 100 },
        }),
      ]);
      setCollege(collegeResponse.data);
      setProfileForm({
        name: collegeResponse.data.name || "",
        state: collegeResponse.data.state || "",
        city: collegeResponse.data.city || "",
        address: collegeResponse.data.address || "",
        website: collegeResponse.data.website || "",
      });
      setPending(pendingResponse.data.items);
      setApproved(approvedResponse.data.items);
      setSuspended(suspendedResponse.data.items);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to load college data");
    } finally {
      setLoading(false);
    }
  }, [collegeId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateMembership = async (membershipId, action) => {
    setActionId(membershipId);
    setError("");
    try {
      await api.patch(`/colleges/${collegeId}/memberships/${membershipId}`, { action });
      await loadData();
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to update membership");
    } finally {
      setActionId("");
    }
  };

  const updateProfile = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api.patch(`/colleges/${collegeId}`, profileForm);
      await loadData();
    } catch (requestError) {
      setError(requestError?.response?.data?.message || "Unable to update college profile");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-gray-50 px-6 py-12">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold">
                {collegeId ? college?.name || "College membership management" : "My college memberships"}
              </h1>
              {collegeId && college && (
                <p className="mt-1 text-gray-600">{college.city}, {college.state}</p>
              )}
            </div>
            <Link to="/colleges" className="text-red-600 hover:underline">
              College directory
            </Link>
          </div>

          {error && <div className="mb-5 rounded bg-red-100 p-3 text-red-700">{error}</div>}
          {loading ? (
            <p className="py-8 text-center text-gray-500">Loading...</p>
          ) : collegeId ? (
            <div className="space-y-8">
              <section className="rounded-xl bg-white p-6 shadow">
                <h2 className="mb-4 text-xl font-semibold">College profile</h2>
                <form onSubmit={updateProfile} className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <input
                    required
                    maxLength={180}
                    value={profileForm.name}
                    onChange={(event) =>
                      setProfileForm({ ...profileForm, name: event.target.value })
                    }
                    className="rounded-lg border px-4 py-2"
                    placeholder="College name"
                  />
                  <input
                    required
                    maxLength={100}
                    value={profileForm.state}
                    onChange={(event) =>
                      setProfileForm({ ...profileForm, state: event.target.value })
                    }
                    className="rounded-lg border px-4 py-2"
                    placeholder="State"
                  />
                  <input
                    required
                    maxLength={100}
                    value={profileForm.city}
                    onChange={(event) =>
                      setProfileForm({ ...profileForm, city: event.target.value })
                    }
                    className="rounded-lg border px-4 py-2"
                    placeholder="City"
                  />
                  <input
                    type="url"
                    maxLength={300}
                    value={profileForm.website}
                    onChange={(event) =>
                      setProfileForm({ ...profileForm, website: event.target.value })
                    }
                    className="rounded-lg border px-4 py-2"
                    placeholder="Website"
                  />
                  <input
                    maxLength={500}
                    value={profileForm.address}
                    onChange={(event) =>
                      setProfileForm({ ...profileForm, address: event.target.value })
                    }
                    className="rounded-lg border px-4 py-2 md:col-span-2"
                    placeholder="Address"
                  />
                  <button className="rounded-lg bg-red-600 px-4 py-2 text-white md:col-span-2">
                    Save college profile
                  </button>
                </form>
              </section>

              <section className="rounded-xl bg-white p-6 shadow">
                <h2 className="mb-4 text-xl font-semibold">Suspended memberships</h2>
                {suspended.length === 0 ? (
                  <p className="text-gray-500">No suspended memberships.</p>
                ) : (
                  <div className="divide-y">
                    {suspended.map((membership) => (
                      <div key={membership._id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                        <div>
                          <p className="font-semibold">{membership.user?.name || "User"}</p>
                          <p className="text-sm capitalize text-gray-500">
                            {membership.role.replaceAll("_", " ")} · Suspended
                          </p>
                        </div>
                        {membership.role !== "college_admin" && (
                          <button
                            disabled={actionId === membership._id}
                            onClick={() => updateMembership(membership._id, "restore")}
                            className="rounded border border-green-600 px-3 py-2 text-green-700 disabled:opacity-60"
                          >
                            Restore
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-xl bg-white p-6 shadow">
                <h2 className="mb-4 text-xl font-semibold">Pending membership requests</h2>
                {pending.length === 0 ? (
                  <p className="text-gray-500">No pending requests.</p>
                ) : (
                  <div className="divide-y">
                    {pending.map((membership) => (
                      <div key={membership._id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                        <div>
                          <p className="font-semibold">{membership.user?.name || "User"}</p>
                          <p className="text-sm text-gray-500">Student membership · Pending</p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            disabled={actionId === membership._id}
                            onClick={() => updateMembership(membership._id, "approve")}
                            className="rounded bg-green-600 px-3 py-2 text-white disabled:opacity-60"
                          >
                            Approve
                          </button>
                          <button
                            disabled={actionId === membership._id}
                            onClick={() => updateMembership(membership._id, "reject")}
                            className="rounded border px-3 py-2 text-gray-700 disabled:opacity-60"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-xl bg-white p-6 shadow">
                <h2 className="mb-4 text-xl font-semibold">Approved memberships</h2>
                {approved.length === 0 ? (
                  <p className="text-gray-500">No approved memberships.</p>
                ) : (
                  <div className="divide-y">
                    {approved.map((membership) => (
                      <div key={membership._id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                        <div>
                          <p className="font-semibold">{membership.user?.name || "User"}</p>
                          <p className="text-sm capitalize text-gray-500">
                            {membership.role.replaceAll("_", " ")}
                          </p>
                        </div>
                        {membership.role !== "college_admin" && (
                          <div className="flex flex-wrap gap-2">
                            {membership.role === "student" ? (
                              <button
                                disabled={actionId === membership._id}
                                onClick={() =>
                                  updateMembership(membership._id, "promote_to_event_coordinator")
                                }
                                className="rounded border border-red-600 px-3 py-2 text-red-700 disabled:opacity-60"
                              >
                                Make event coordinator
                              </button>
                            ) : (
                              <button
                                disabled={actionId === membership._id}
                                onClick={() =>
                                  updateMembership(membership._id, "demote_to_student")
                                }
                                className="rounded border px-3 py-2 disabled:opacity-60"
                              >
                                Revoke coordinator role
                              </button>
                            )}
                            <button
                              disabled={actionId === membership._id}
                              onClick={() => updateMembership(membership._id, "suspend")}
                              className="rounded border px-3 py-2 text-gray-700 disabled:opacity-60"
                            >
                              Suspend
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : memberships.length === 0 ? (
            <div className="rounded-xl bg-white p-8 text-center shadow">
              <p className="text-gray-600">You do not have any college memberships yet.</p>
              <Link to="/colleges" className="mt-4 inline-block text-red-600 hover:underline">
                Browse colleges
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {memberships.map((membership) => (
                <article key={membership._id} className="rounded-xl bg-white p-6 shadow">
                  <h2 className="text-xl font-semibold">{membership.college?.name || "College"}</h2>
                  <p className="mt-1 text-gray-600">
                    {membership.college?.city}, {membership.college?.state}
                  </p>
                  <p className="mt-3 text-sm capitalize text-gray-500">
                    {membership.role.replaceAll("_", " ")} · {membership.status}
                  </p>
                  {membership.role === "college_admin" && membership.status === "approved" && (
                    <Link
                      to={`/college/${membership.college._id}`}
                      className="mt-4 inline-block rounded border border-red-600 px-4 py-2 text-red-700"
                    >
                      Manage memberships
                    </Link>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
}

export default CollegeDashboard;
