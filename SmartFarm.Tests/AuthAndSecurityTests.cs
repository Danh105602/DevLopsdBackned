using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using WebApplication1.Data;
using WebApplication1.DTOs;
using WebApplication1.Exceptions;
using WebApplication1.Repositories;
using WebApplication1.Services;
using Xunit;

namespace SmartFarm.Tests;

public sealed class AuthAndSecurityTests
{
    private static (AppDbContext Db, UserService Service) CreateUserService()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"smartfarm-auth-{Guid.NewGuid():N}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        var db = new AppDbContext(options, new HttpContextAccessor());
        var repo = new UserRepository(db);
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "SmartFarmUnitTestSuperSecretSigningKey_2026_Min32Chars!",
                ["Jwt:Issuer"] = "SmartFarmTest",
                ["Jwt:Audience"] = "SmartFarmTestClient"
            })
            .Build();
        return (db, new UserService(repo, config));
    }

    [Fact]
    public async Task Register_Login_RefreshRotation_And_Logout_WorkEndToEnd()
    {
        var (db, service) = CreateUserService();
        await using var _ = db;

        var registered = await service.Register(new UserRegister
        {
            Username = "farmer_test",
            Email = "farmer@smartfarm.vn",
            FullName = "Nông dân Test",
            Password = "Password@123"
        });
        Assert.Equal("farmer_test", registered.Username);
        Assert.Equal("Farmer", registered.Role);

        // Duplicate username rejected
        await Assert.ThrowsAsync<ConflictException>(() => service.Register(new UserRegister
        {
            Username = "farmer_test",
            Email = "other@smartfarm.vn",
            FullName = "Other",
            Password = "Password@123"
        }));

        // Wrong password returns null
        var failedLogin = await service.Login(new UserLogin { Username = "farmer_test", Password = "WrongPassword!" });
        Assert.Null(failedLogin);

        // Valid login issues tokens
        var auth = await service.Login(new UserLogin { Username = "farmer_test", Password = "Password@123" });
        Assert.NotNull(auth);
        Assert.False(string.IsNullOrWhiteSpace(auth!.AccessToken));
        Assert.False(string.IsNullOrWhiteSpace(auth.RefreshToken));

        // Refresh rotates token and revokes old one
        var rotated = await service.RefreshToken(new RefreshTokenRequest { RefreshToken = auth.RefreshToken });
        Assert.NotNull(rotated);
        Assert.NotEqual(auth.RefreshToken, rotated!.RefreshToken);

        // Reusing old refresh token must fail
        var replay = await service.RefreshToken(new RefreshTokenRequest { RefreshToken = auth.RefreshToken });
        Assert.Null(replay);

        // Logout revokes current token
        var loggedOut = await service.Logout(new RefreshTokenRequest { RefreshToken = rotated.RefreshToken });
        Assert.True(loggedOut);
    }

    [Fact]
    public async Task ChangePassword_RevokesAllSessions_And_UpdatesCredentials()
    {
        var (db, service) = CreateUserService();
        await using var _ = db;

        var user = await service.Register(new UserRegister
        {
            Username = "sec_user",
            Email = "sec@smartfarm.vn",
            FullName = "Security Test",
            Password = "OldPassword@123"
        });

        var login1 = await service.Login(new UserLogin { Username = "sec_user", Password = "OldPassword@123" });
        var login2 = await service.Login(new UserLogin { Username = "sec_user", Password = "OldPassword@123" });
        Assert.NotNull(login1);
        Assert.NotNull(login2);

        var sessionsBefore = await service.GetSessionsAsync(user.Id);
        Assert.Equal(2, sessionsBefore.Count(s => s.IsActive));

        // Wrong current password rejected
        var wrongChange = await service.ChangePasswordAsync(user.Id, new ChangePasswordRequest
        {
            CurrentPassword = "NotRightPassword",
            NewPassword = "NewPassword@456",
            RevokeOtherSessions = true
        });
        Assert.False(wrongChange.Success);

        // Valid password change revokes active sessions
        var okChange = await service.ChangePasswordAsync(user.Id, new ChangePasswordRequest
        {
            CurrentPassword = "OldPassword@123",
            NewPassword = "NewPassword@456",
            RevokeOtherSessions = true
        });
        Assert.True(okChange.Success);

        var sessionsAfter = await service.GetSessionsAsync(user.Id);
        Assert.Equal(0, sessionsAfter.Count(s => s.IsActive));

        // Old password no longer works, new password works
        Assert.Null(await service.Login(new UserLogin { Username = "sec_user", Password = "OldPassword@123" }));
        Assert.NotNull(await service.Login(new UserLogin { Username = "sec_user", Password = "NewPassword@456" }));
    }
}
